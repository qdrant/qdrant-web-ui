import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useClient } from '../context/client-context';
import SearchBar from '../components/Collections/SearchBar';
import { Typography, Grid, Pagination, Box, Skeleton, IconButton, Tooltip, Button } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import { RefreshCw } from 'lucide-react';
import ErrorNotifier from '../components/ToastNotifications/ErrorNotifier';
import { CenteredFrame } from '../components/Common/CenteredFrame';
import { PAGE_CONTENT_WIDTH } from '../theme/constants';
import { SnapshotsUpload } from '../components/Snapshots/SnapshotsUpload';
import { getErrorMessage } from '../lib/get-error-message';
import CollectionsList from '../components/Collections/CollectionsList';
import { debounce } from 'lodash';
import { useMaxCollections } from '../context/telemetry-context';
import CreateCollectionButton from '../components/Collections/CreateCollection/CreateCollectionButton';
import ConfirmationDialog from '../components/Common/ConfirmationDialog';

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`;

function Collections() {
  const [rawCollections, setRawCollections] = useState(null);
  const [collections, setCollections] = useState(null);
  const [filteredCollections, setFilteredCollections] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMessage, setErrorMessage] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { client: qdrantClient, isRestricted } = useClient();
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 5;
  const [selectedCollections, setSelectedCollections] = useState(new Set());
  const [openBulkDeleteDialog, setOpenBulkDeleteDialog] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState(null);

  const { maxCollections } = useMaxCollections();

  // Each list load gets an id. Only the latest load may update the list, so a slow response for an
  // older search can't overwrite the results of a newer one.
  const latestRequestIdRef = useRef(0);

  const getErrorMessageWithApiKey = useCallback(
    (error) => {
      const apiKey = qdrantClient.getApiKey();
      return getErrorMessage(error, { withApiKey: { apiKey } });
    },
    [qdrantClient]
  );

  // `shard_number` is only the *default* number of shards per shard key for custom sharding
  // (each shard key can be created with its own `shards_number`), so the actual total shard
  // count has to be read from the collection cluster info.
  const getShardInfo = useCallback(
    async (collectionName, collectionData) => {
      if (isRestricted || collectionData.config?.params?.sharding_method !== 'custom') {
        return {};
      }
      try {
        const res = await qdrantClient.api('cluster').collectionClusterInfo({ collection_name: collectionName });
        const clusterInfo = res.data?.result ?? {};
        const shards = [...(clusterInfo.local_shards ?? []), ...(clusterInfo.remote_shards ?? [])];
        const shardKeys = new Set(shards.filter((shard) => shard.shard_key != null).map((shard) => shard.shard_key));
        const shardCount = Number(clusterInfo.shard_count);
        if (!Number.isFinite(shardCount)) {
          return {};
        }
        return {
          shard_count: shardCount,
          shard_keys_count: shardKeys.size,
        };
      } catch {
        // Cluster info is unavailable (e.g. insufficient permissions), fall back to `shard_number`
        return {};
      }
    },
    [qdrantClient, isRestricted]
  );

  const getCollectionsCall = useCallback(
    async (page = 1) => {
      const requestId = ++latestRequestIdRef.current;
      const isStale = () => requestId !== latestRequestIdRef.current;
      try {
        const allCollections = await qdrantClient.getCollections();
        const aliases = await qdrantClient.getAliases();
        const sortedCollections = allCollections.collections.sort((a, b) => a.name.localeCompare(b.name));
        setCollections(sortedCollections);

        const nextPageCollections = sortedCollections.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

        const nextRawCollections = await Promise.all(
          nextPageCollections.map(async (collection) => {
            const collectionAliases = aliases.aliases
              .filter((alias) => alias.collection_name === collection.name)
              .map((alias) => alias.alias_name);
            try {
              const collectionData = await qdrantClient.getCollection(collection.name);
              const shardInfo = await getShardInfo(collection.name, collectionData);
              return {
                name: collection.name,
                ...collectionData,
                ...shardInfo,
                aliases: [...collectionAliases],
              };
            } catch (error) {
              return {
                name: collection.name,
                error: getErrorMessageWithApiKey(error) || 'Failed to load collection info',
                aliases: [...collectionAliases],
              };
            }
          })
        );

        if (isStale()) return;
        setRawCollections(nextRawCollections.sort((a, b) => a.name.localeCompare(b.name)));
        setErrorMessage(null);
      } catch (error) {
        if (isStale()) return;
        const message = getErrorMessageWithApiKey(error);
        message && setErrorMessage(message);
        setRawCollections(null);
      }
    },
    [qdrantClient, getErrorMessageWithApiKey, getShardInfo]
  );

  const getFilteredCollectionsCall = useCallback(
    async (query) => {
      // Nothing to filter until the first load has the collection names. Return before taking a
      // request id, so the first load isn't treated as stale and can still fill the list.
      if (!collections) return;
      const requestId = ++latestRequestIdRef.current;
      const isStale = () => requestId !== latestRequestIdRef.current;
      try {
        const filtered = collections.filter((collection) => collection.name.match(query));
        setFilteredCollections(filtered);
        const nextRawCollections = await Promise.all(
          filtered.map(async (collection) => {
            try {
              const collectionData = await qdrantClient.getCollection(collection.name);
              const shardInfo = await getShardInfo(collection.name, collectionData);
              return {
                name: collection.name,
                ...collectionData,
                ...shardInfo,
              };
            } catch (error) {
              return {
                name: collection.name,
                error: getErrorMessageWithApiKey(error) || 'Failed to load collection info',
              };
            }
          })
        );

        if (isStale()) return;
        setRawCollections(nextRawCollections.sort((a, b) => a.name.localeCompare(b.name)));
        setErrorMessage(null);
      } catch (error) {
        if (isStale()) return;
        const message = getErrorMessageWithApiKey(error);
        message && setErrorMessage(message);
        setRawCollections(null);
      }
    },
    [collections, qdrantClient, getErrorMessageWithApiKey, getShardInfo]
  );

  useEffect(() => {
    getCollectionsCall(currentPage);
  }, [currentPage, getCollectionsCall]);

  useEffect(() => {
    setSelectedCollections(new Set());
    if (!searchQuery) {
      // Drop a search that is still waiting in the debounce, or it would replace the full list
      debouncedGetFilteredCollectionsCall.cancel();
      getCollectionsCall(currentPage);
    } else {
      debouncedGetFilteredCollectionsCall(searchQuery);
    }
  }, [searchQuery, currentPage, getCollectionsCall]);

  const debouncedGetFilteredCollectionsCall = useMemo(
    () => debounce(getFilteredCollectionsCall, 100),
    [getFilteredCollectionsCall]
  );

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await getCollectionsCall(currentPage);
    setIsRefreshing(false);
  }, [getCollectionsCall, currentPage]);

  const refreshCollection = useCallback(
    async (collectionName) => {
      setIsRefreshing(true);
      try {
        const collectionData = await qdrantClient.getCollection(collectionName);
        const shardInfo = await getShardInfo(collectionName, collectionData);
        setRawCollections((prev) =>
          prev.map((c) => (c.name === collectionName ? { ...c, ...collectionData, ...shardInfo, error: null } : c))
        );
        setErrorMessage(null);
      } catch (error) {
        const message = getErrorMessageWithApiKey(error) || 'Failed to load collection info';
        setRawCollections((prev) => prev.map((c) => (c.name === collectionName ? { ...c, error: message } : c)));
      } finally {
        setIsRefreshing(false);
      }
    },
    [qdrantClient, getErrorMessageWithApiKey, getShardInfo]
  );

  const handlePageChange = (event, value) => {
    setCurrentPage(value);
    setSelectedCollections(new Set());
  };

  const handleToggleSelect = useCallback((name) => {
    setSelectedCollections((prev) => {
      const next = new Set(prev);
      next.has(name) ? next.delete(name) : next.add(name);
      return next;
    });
  }, []);

  const handleSelectAll = useCallback(
    (pageCollections) => {
      const allSelected = pageCollections.every((c) => selectedCollections.has(c.name));
      if (allSelected) {
        setSelectedCollections(new Set());
      } else {
        setSelectedCollections(new Set(pageCollections.map((c) => c.name)));
      }
    },
    [selectedCollections]
  );

  const handleBulkDelete = useCallback(async () => {
    const names = Array.from(selectedCollections);
    const errors = [];
    for (const name of names) {
      try {
        await qdrantClient.deleteCollection(name);
      } catch (error) {
        errors.push(`${name}: ${getErrorMessageWithApiKey(error) || 'Deletion failed'}`);
      }
    }
    setSelectedCollections(new Set());
    await getCollectionsCall(currentPage);
    if (errors.length > 0) {
      setBulkDeleteError(`Failed to delete: ${errors.join('; ')}`);
    }
  }, [selectedCollections, qdrantClient, getCollectionsCall, currentPage, getErrorMessageWithApiKey]);

  const displayCollections = searchQuery ? filteredCollections : collections;

  return (
    <>
      <CenteredFrame>
        {errorMessage !== null && <ErrorNotifier message={errorMessage} />}

        <Grid container maxWidth={PAGE_CONTENT_WIDTH.wide} width={'100%'} spacing={3}>
          <Grid
            size={{
              xs: 12,
              md: 5,
            }}
          >
            <Typography
              variant="h4"
              component={'h1'}
              sx={{ lineHeight: '1', display: 'flex', alignItems: 'center', gap: 1 }}
            >
              Collections{' '}
              {maxCollections && displayCollections ? `(${displayCollections.length} / ${maxCollections})` : ''}
              <Tooltip title="Refresh collections">
                <span>
                  <IconButton
                    onClick={handleRefresh}
                    disabled={isRefreshing}
                    size="small"
                    aria-label="Refresh collections list"
                    sx={{ color: 'text.primary' }}
                  >
                    <RefreshCw
                      size="1.25rem"
                      style={{
                        animation: isRefreshing ? `${spin} 1s linear infinite` : 'none',
                      }}
                    />
                  </IconButton>
                </span>
              </Tooltip>
            </Typography>
          </Grid>
          <Grid
            sx={{ display: 'flex', alignItems: 'center', justifyContent: { md: 'end' }, gap: 2 }}
            size={{
              xs: 12,
              md: 7,
            }}
          >
            {selectedCollections.size > 0 && (
              <Button
                variant="contained"
                color="error"
                onClick={() => setOpenBulkDeleteDialog(true)}
                aria-label={`Delete ${selectedCollections.size} selected collection(s)`}
              >
                Delete ({selectedCollections.size})
              </Button>
            )}
            <CreateCollectionButton />
            <SnapshotsUpload onComplete={() => getCollectionsCall(currentPage)} key={'snapshots'} />
          </Grid>
          <Grid size={12} mb={2}>
            <SearchBar value={searchQuery} setValue={setSearchQuery} />
          </Grid>

          {errorMessage && (
            <Grid textAlign={'center'} mt={3} size={12}>
              <Typography>⚠ Error: {errorMessage}</Typography>
            </Grid>
          )}
          {!displayCollections && !errorMessage && (
            <Grid textAlign={'center'} size={12}>
              <Skeleton variant="rounded" height={70} animation="wave" sx={{ mb: 1 }} />
              <Skeleton variant="rounded" height={70} animation="wave" sx={{ mb: 1 }} />
              <Skeleton variant="rounded" height={70} animation="wave" sx={{ mb: 1 }} />
            </Grid>
          )}
          {displayCollections && !errorMessage && displayCollections.length === 0 && (
            <Grid textAlign={'center'} mt={3} size={12}>
              <Typography> 📪 No collection is present</Typography>
            </Grid>
          )}

          {rawCollections?.length && !errorMessage ? (
            <Grid size={12}>
              <CollectionsList
                collections={rawCollections}
                getCollectionsCall={() => getCollectionsCall(currentPage)}
                refreshCollection={refreshCollection}
                isRefreshing={isRefreshing}
                selectedCollections={selectedCollections}
                handleToggleSelect={handleToggleSelect}
                handleSelectAll={handleSelectAll}
              />
              {displayCollections && displayCollections.length > PAGE_SIZE && (
                <Box justifyContent="center" display="flex" mt={3}>
                  <Pagination
                    shape={'rounded'}
                    count={Math.ceil(displayCollections.length / PAGE_SIZE)}
                    page={currentPage}
                    onChange={handlePageChange}
                  />
                </Box>
              )}
            </Grid>
          ) : (
            <></>
          )}
        </Grid>
      </CenteredFrame>
      {bulkDeleteError && <ErrorNotifier message={bulkDeleteError} />}
      <ConfirmationDialog
        open={openBulkDeleteDialog}
        onClose={() => setOpenBulkDeleteDialog(false)}
        title={`Delete ${selectedCollections.size} collection${selectedCollections.size !== 1 ? 's' : ''}?`}
        content={
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {Array.from(selectedCollections).map((col) => (
              <li key={col}>{col}</li>
            ))}
          </ul>
        }
        warning={
          'Deleting collections cannot be undone. ' +
          'Make sure you have backed up all important data before proceeding.'
        }
        actionName={'Delete'}
        actionHandler={handleBulkDelete}
      />
    </>
  );
}

export default Collections;

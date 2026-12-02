import React, { useState, useEffect, useCallback } from 'react';
import { Box, Card, CardContent, CardHeader, Typography, Switch, Button, Alert, CircularProgress } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { Network } from 'lucide-react';
import { axiosInstance as axios } from '../../common/axios';

export const SHARED_INDEXING_PATH = '/cluster/settings/shared_indexing';

const readErrorMessage = (err) =>
  err?.response?.data?.status?.error || err?.message || 'Failed to reach the shared indexing API.';

// The endpoint only exists on Qdrant >= 1.20.4, and reading it needs global
// read access. In either case there is nothing useful to show, so the card is
// hidden instead of showing an error.
const isUnavailable = (err) => [403, 404].includes(err?.response?.status);

// Runtime switch for shared (remote) indexing: whether new index builds go to
// the indexing service configured in `indexing_service`, or stay local.
// The switch is cluster-wide and applied through consensus; `configured` is
// reported by the peer serving the request.
function SharedIndexingCard() {
  // Latest GET result ({ configured, enabled }), `null` until loaded.
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const loadStatus = useCallback(async () => {
    const result = (await axios.get(SHARED_INDEXING_PATH)).data?.result ?? null;
    setStatus(result);
    return result;
  }, []);

  const load = useCallback(
    (isActive = () => true) => {
      setLoading(true);
      return loadStatus()
        .then(() => isActive() && setError(null))
        .catch((err) => {
          if (!isActive()) return;
          if (isUnavailable(err)) {
            setHidden(true);
          } else {
            setError(readErrorMessage(err));
          }
        })
        .finally(() => isActive() && setLoading(false));
    },
    [loadStatus]
  );

  useEffect(() => {
    let active = true;
    load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  const toggle = async (enabled) => {
    const previous = status;
    setSaving(true);
    // Show the new position right away; the GET below confirms it, and a
    // refused change restores the previous state.
    setStatus((prev) => ({ ...prev, enabled }));
    try {
      await axios.put(`${SHARED_INDEXING_PATH}?wait=true`, { enabled });
      setError(null);
    } catch (err) {
      setStatus(previous);
      setError(readErrorMessage(err));
    }
    try {
      await loadStatus();
    } catch {
      // Keep the last known state; the error above (if any) is already shown.
    } finally {
      setSaving(false);
    }
  };

  if (hidden) {
    return null;
  }

  const configured = Boolean(status?.configured);
  const enabled = Boolean(status?.enabled);

  return (
    <Card elevation={0}>
      <CardHeader
        title="Shared Indexing"
        variant="heading"
        sx={{ flexGrow: 1 }}
        action={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mr: 1 }}>
            {saving && <CircularProgress size={16} sx={{ mr: 0.5 }} aria-label="Saving" />}
            <Typography
              component="span"
              variant="body2"
              sx={{ color: enabled ? 'text.secondary' : 'text.primary', fontWeight: 500 }}
            >
              Off
            </Typography>
            <Switch
              checked={enabled}
              onChange={(event) => toggle(event.target.checked)}
              disabled={loading || saving || !status || !configured}
              inputProps={{ 'aria-label': 'Enable shared indexing' }}
            />
            <Typography
              component="span"
              variant="body2"
              sx={{ color: enabled ? 'text.primary' : 'text.secondary', fontWeight: 500 }}
            >
              On
            </Typography>
          </Box>
        }
      />
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        {loading && !status ? (
          <Box sx={{ minHeight: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5 }}>
            <CircularProgress size={20} />
            <Typography variant="body2" color="text.secondary">
              Loading shared indexing…
            </Typography>
          </Box>
        ) : !status ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-start' }}>
            <Alert severity="error" sx={{ width: '100%' }}>
              {error || 'Could not load the shared indexing status.'}
            </Alert>
            <Button variant="outlined" color="inherit" onClick={() => load()}>
              Retry
            </Button>
          </Box>
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {error && (
              <Alert severity="error" onClose={() => setError(null)}>
                {error}
              </Alert>
            )}

            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, opacity: configured ? 1 : 0.55 }}>
              <Box
                aria-hidden
                sx={{
                  flexShrink: 0,
                  width: 40,
                  height: 40,
                  borderRadius: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'primary.main',
                  backgroundColor: (theme) =>
                    alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.18 : 0.1),
                }}
              >
                <Network size="1.25rem" />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 500, fontSize: '0.9375rem', lineHeight: 1.3 }}>
                  {!configured
                    ? 'Not configured'
                    : enabled
                    ? 'New index builds go to the indexing service'
                    : 'New index builds run locally'}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  Send new HNSW index builds to the external indexing service on every peer of the cluster. Builds
                  already running on the indexing service are not stopped when it is turned off.
                </Typography>
              </Box>
            </Box>

            {!configured && (
              <Alert severity="info">
                The indexing service is not configured on this peer. Set <code>indexing_service</code> in the Qdrant
                configuration to use shared indexing.
              </Alert>
            )}
          </Box>
        )}
      </CardContent>
    </Card>
  );
}

export default SharedIndexingCard;

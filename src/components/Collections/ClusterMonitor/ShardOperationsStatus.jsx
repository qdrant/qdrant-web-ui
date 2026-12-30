import React from 'react';
import PropTypes from 'prop-types';
import { Alert, AlertTitle, Box, Typography } from '@mui/material';
import StatusSpinner from './StatusSpinner';

const listShards = (shardIds) => `${shardIds.length === 1 ? 'shard' : 'shards'} ${shardIds.join(', ')}`;

/**
 * Headline for a replication factor change the cluster is still applying, e.g.
 * "Changing replication factor to 3: adding replicas of shards 0, 1".
 * @param {{target: number, adding: Array<number>, removing: Array<number>}} replication
 * @return {?string}
 */
const describeReplication = ({ target, adding, removing }) => {
  const changes = [];
  if (adding.length > 0) changes.push(`adding replicas of ${listShards(adding)}`);
  if (removing.length > 0) changes.push(`removing replicas of ${listShards(removing)}`);
  if (changes.length === 0) return null;
  return `Changing replication factor to ${target}: ${changes.join(', ')}`;
};

/**
 * One line per transfer, e.g. "Shard 4: replicating from peer 2 to peer 3 (stream_records)".
 * @param {Object} transfer
 * @return {string}
 */
const describeTransfer = ({ shard_id: shardId, from, to, sync, method }) => {
  const action = sync ? 'replicating' : 'moving';
  return `Shard ${shardId}: ${action} from peer ${from} to peer ${to}${method ? ` (${method})` : ''}`;
};

/**
 * Progress of shard transfers and of replication factor changes of a collection.
 * Renders nothing when neither is running. A transfer reports its progress in
 * `comment`, but only on its source peer, so it is shown when present.
 * @param {Object} props
 * @param {Array<Object>} props.transfers - running shard transfers
 * @param {?{target: number, adding: Array<number>, removing: Array<number>}} props.replication -
 *   shards whose replicas do not match the replication factor yet
 * @return {?React.JSX.Element}
 */
const ShardOperationsStatus = ({ transfers = [], replication = null }) => {
  const replicationHeadline = replication ? describeReplication(replication) : null;

  if (transfers.length === 0 && !replicationHeadline) {
    return null;
  }

  const headline =
    replicationHeadline ??
    (transfers.length === 1 ? 'Shard transfer in progress' : `${transfers.length} shard transfers in progress`);

  return (
    <Alert
      severity="info"
      role="status"
      aria-live="polite"
      icon={<StatusSpinner />}
      sx={{ '& .MuiAlert-icon': { alignItems: 'center' } }}
    >
      <AlertTitle sx={{ mb: 0 }}>{headline}</AlertTitle>
      {transfers.map((transfer) => {
        const comment = transfer.comment?.trim();
        return (
          <Typography variant="body2" key={`${transfer.shard_id}-${transfer.from}-${transfer.to}`}>
            {describeTransfer(transfer)}
            {comment && (
              <Box component="span" sx={{ opacity: 0.75 }}>
                {` · ${comment}`}
              </Box>
            )}
          </Typography>
        );
      })}
    </Alert>
  );
};

ShardOperationsStatus.propTypes = {
  transfers: PropTypes.arrayOf(
    PropTypes.shape({
      shard_id: PropTypes.number.isRequired,
      from: PropTypes.number.isRequired,
      to: PropTypes.number.isRequired,
      sync: PropTypes.bool,
      method: PropTypes.string,
      comment: PropTypes.string,
    })
  ),
  replication: PropTypes.shape({
    target: PropTypes.number.isRequired,
    adding: PropTypes.arrayOf(PropTypes.number).isRequired,
    removing: PropTypes.arrayOf(PropTypes.number).isRequired,
  }),
};

export default ShardOperationsStatus;

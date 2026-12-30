import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { describe, it, expect } from 'vitest';
import ShardOperationsStatus from './ShardOperationsStatus';
import { getReplicationChanges, getShardTransfers } from './shardOperations';

const renderWithTheme = (component) => render(<ThemeProvider theme={createTheme()}>{component}</ThemeProvider>);

const transfer = (overrides = {}) => ({
  shard_id: 4,
  from: 2,
  to: 3,
  sync: false,
  method: 'stream_records',
  ...overrides,
});

const replication = (overrides = {}) => ({ target: 2, adding: [], removing: [], ...overrides });

describe('ShardOperationsStatus', () => {
  it('should render nothing when nothing is running', () => {
    const { container } = renderWithTheme(<ShardOperationsStatus transfers={[]} replication={replication()} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('should describe a transfer with its reported progress', () => {
    renderWithTheme(
      <ShardOperationsStatus transfers={[transfer({ comment: 'Transferring records (10/20), ETA: 5s' })]} />
    );

    expect(screen.getByText('Shard transfer in progress')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Shard 4: moving from peer 2 to peer 3 (stream_records) · Transferring records (10/20), ETA: 5s'
    );
  });

  it('should count several transfers and mark replications', () => {
    renderWithTheme(<ShardOperationsStatus transfers={[transfer(), transfer({ shard_id: 5, sync: true })]} />);

    expect(screen.getByText('2 shard transfers in progress')).toBeInTheDocument();
    expect(screen.getByText('Shard 5: replicating from peer 2 to peer 3 (stream_records)')).toBeInTheDocument();
  });

  it('should headline a replication factor change', () => {
    renderWithTheme(
      <ShardOperationsStatus
        transfers={[transfer({ sync: true })]}
        replication={replication({ target: 3, adding: [0, 4] })}
      />
    );

    expect(screen.getByText('Changing replication factor to 3: adding replicas of shards 0, 4')).toBeInTheDocument();
    expect(screen.getByText('Shard 4: replicating from peer 2 to peer 3 (stream_records)')).toBeInTheDocument();
  });

  it('should describe removed replicas', () => {
    renderWithTheme(<ShardOperationsStatus replication={replication({ target: 1, removing: [2] })} />);

    expect(screen.getByRole('status')).toHaveTextContent(
      'Changing replication factor to 1: removing replicas of shard 2'
    );
  });
});

describe('shardOperations', () => {
  const cluster = {
    peers: [1, 2, 3],
    shards: [
      { shard_id: 0, peer_id: 1 },
      { shard_id: 0, peer_id: 2 },
      { shard_id: 1, peer_id: 2 },
      { shard_id: 2, peer_id: 1 },
      { shard_id: 2, peer_id: 2 },
      { shard_id: 2, peer_id: 3 },
    ],
    shard_transfers: [transfer(), transfer({ method: 'resharding_stream_records' })],
  };

  it('should leave resharding transfers to the resharding status', () => {
    expect(getShardTransfers(cluster)).toEqual([transfer()]);
  });

  it('should find shards with too few or too many replicas', () => {
    expect(getReplicationChanges(cluster, 2)).toEqual({ target: 2, adding: [1], removing: [2] });
  });

  it('should cap the target by the number of peers', () => {
    expect(getReplicationChanges(cluster, 5)).toEqual({ target: 3, adding: [0, 1], removing: [] });
  });
});

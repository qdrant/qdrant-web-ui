/**
 * Transfers that are not part of a resharding operation. Resharding moves its
 * points with `resharding_stream_records` transfers, which the resharding status
 * already covers.
 * @param {Object} cluster - collection cluster info, as built by the cluster monitor
 * @return {Array<Object>} shard transfers
 */
export function getShardTransfers(cluster) {
  return (cluster?.shard_transfers ?? []).filter((transfer) => transfer.method !== 'resharding_stream_records');
}

/**
 * Shards whose number of replicas does not match the replication factor yet, as
 * after a change of the replication factor that the cluster is still applying.
 * The target is capped by the number of peers, which no shard can exceed.
 * @param {Object} cluster - collection cluster info, as built by the cluster monitor
 * @param {number} replicationFactor - replication factor of the collection
 * @return {{target: number, adding: Array<number>, removing: Array<number>}} shard ids, sorted
 */
export function getReplicationChanges(cluster, replicationFactor) {
  const target = Math.min(replicationFactor, cluster?.peers?.length ?? 0);
  const replicaCounts = new Map();
  (cluster?.shards ?? []).forEach((shard) => {
    replicaCounts.set(shard.shard_id, (replicaCounts.get(shard.shard_id) ?? 0) + 1);
  });

  const adding = [];
  const removing = [];
  replicaCounts.forEach((count, shardId) => {
    if (count < target) adding.push(shardId);
    if (count > target) removing.push(shardId);
  });

  const byId = (a, b) => a - b;
  return { target, adding: adding.sort(byId), removing: removing.sort(byId) };
}

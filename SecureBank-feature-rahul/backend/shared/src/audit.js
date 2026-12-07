'use strict';

async function recordAudit(pool, {
  actorId = null,
  actorRole = null,
  action,
  resourceType,
  resourceId = null,
  metadata = {},
  ipAddress = null,
}) {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [
        actorId,
        actorRole,
        action,
        resourceType,
        resourceId ? String(resourceId) : null,
        JSON.stringify(metadata || {}),
        ipAddress,
      ]
    );
  } catch (err) {
    console.error(JSON.stringify({ msg: 'audit_log_failed', action, error: err.message }));
  }
}

module.exports = { recordAudit };

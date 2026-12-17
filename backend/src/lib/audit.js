export async function audit(client, user, action, entity = '', detail = null) {
  await client.query('INSERT INTO audit_logs (action, usercode, entity, detail) VALUES ($1,$2,$3,$4)',
    [action, user?.usercode ?? null, entity || '', detail ? JSON.stringify(detail) : null]);
}

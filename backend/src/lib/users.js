import { notFound } from './errors.js';

// Returns the same shape as DEMO_USERS in the frontend (role, shops, facilities, areas), never the password hash.
const profileSql = `
    SELECT u.usercode, u.username, u.fullname, u.phonenumber, u.accountstatus,
      EXISTS (SELECT 1 FROM user_roles ur JOIN role_permissions rp USING(rolecode)
        WHERE ur.usercode=u.usercode AND ur.rolecode='SHIPPER' AND rp.permissioncode='page:pickups') AS pickupenabled,
      ARRAY(SELECT rolecode FROM user_roles r WHERE r.usercode = u.usercode
        ORDER BY (rolecode = 'WAREHOUSE') DESC, rolecode) AS roles,
      coalesce((SELECT array_agg(shopcode ORDER BY shopcode) FROM user_shops s
        WHERE s.usercode = u.usercode AND s.linkstatus = 'ACTIVE'), '{}') AS shops,
      coalesce((SELECT array_agg(facilitycode ORDER BY facilitycode) FROM user_facilities f
        WHERE f.usercode = u.usercode AND f.assignmentstatus = 'ACTIVE' AND (f.validto IS NULL OR f.validto > now())), '{}') AS facilities,
      coalesce((SELECT array_agg(DISTINCT sa.provincecode ORDER BY sa.provincecode) FROM user_service_areas a
        JOIN service_areas sa USING (serviceareacode) WHERE a.usercode = u.usercode AND a.assignmentstatus = 'ACTIVE'
        AND (a.validto IS NULL OR a.validto > now())), '{}') AS areas,
      coalesce((SELECT array_agg(serviceareacode ORDER BY serviceareacode) FROM user_service_areas a
        WHERE a.usercode = u.usercode AND a.assignmentstatus = 'ACTIVE' AND (a.validto IS NULL OR a.validto > now())), '{}') AS serviceareacodes
    FROM users u`;

const withPrimaryRole = user => ({ ...user, role: user.roles[0] ?? null });

export async function listUserProfiles(db, role) {
  const where = role ? ' WHERE EXISTS (SELECT 1 FROM user_roles r WHERE r.usercode=u.usercode AND r.rolecode=$1)' : '';
  return (await db.query(profileSql + where + ' ORDER BY u.usercode', role ? [role] : [])).rows.map(withPrimaryRole);
}

export async function loadUserProfile(db, usercode) {
  const { rows } = await db.query(profileSql + ' WHERE u.usercode=$1', [usercode]);
  if (!rows[0]) throw notFound('Người dùng không tồn tại.');
  return withPrimaryRole(rows[0]);
}

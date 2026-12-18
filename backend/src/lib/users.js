import { notFound } from './errors.js';

// Returns the same shape as DEMO_USERS in the frontend (role, shops, facilities, areas), never the password hash.
export async function loadUserProfile(db, usercode) {
  const { rows } = await db.query(`
    SELECT u.usercode, u.username, u.fullname, u.phonenumber, u.accountstatus,
      (SELECT rolecode FROM user_roles r WHERE r.usercode = u.usercode ORDER BY rolecode LIMIT 1) AS role,
      coalesce((SELECT array_agg(shopcode ORDER BY shopcode) FROM user_shops s
        WHERE s.usercode = u.usercode AND s.linkstatus = 'ACTIVE'), '{}') AS shops,
      coalesce((SELECT array_agg(facilitycode ORDER BY facilitycode) FROM user_facilities f
        WHERE f.usercode = u.usercode AND f.assignmentstatus = 'ACTIVE' AND (f.validto IS NULL OR f.validto > now())), '{}') AS facilities,
      coalesce((SELECT array_agg(DISTINCT sa.provincecode ORDER BY sa.provincecode) FROM user_service_areas a
        JOIN service_areas sa USING (serviceareacode) WHERE a.usercode = u.usercode AND a.assignmentstatus = 'ACTIVE'
        AND (a.validto IS NULL OR a.validto > now())), '{}') AS areas,
      coalesce((SELECT array_agg(serviceareacode ORDER BY serviceareacode) FROM user_service_areas a
        WHERE a.usercode = u.usercode AND a.assignmentstatus = 'ACTIVE' AND (a.validto IS NULL OR a.validto > now())), '{}') AS serviceareacodes
    FROM users u WHERE u.usercode = $1`, [usercode]);
  if (!rows[0]) throw notFound('Người dùng không tồn tại.');
  return rows[0];
}

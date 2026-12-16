CREATE TABLE users (
  usercode varchar(32) PRIMARY KEY,
  username varchar(64) NOT NULL UNIQUE,
  fullname text NOT NULL,
  passwordhash text NOT NULL,
  phonenumber varchar(20),
  accountstatus varchar(20) NOT NULL CHECK (accountstatus IN ('ACTIVE','INACTIVE'))
);

CREATE TABLE roles (
  rolecode varchar(32) PRIMARY KEY,
  rolename text NOT NULL CHECK (rolename <> '')
);

CREATE TABLE permissions (
  permissioncode varchar(64) PRIMARY KEY,
  permissionname text NOT NULL CHECK (permissionname <> '')
);

CREATE TABLE user_roles (
  usercode varchar(32) NOT NULL REFERENCES users ON DELETE CASCADE,
  rolecode varchar(32) NOT NULL REFERENCES roles,
  PRIMARY KEY (usercode, rolecode)
);
CREATE INDEX user_roles_rolecode_idx ON user_roles (rolecode);

CREATE TABLE role_permissions (
  rolecode varchar(32) NOT NULL REFERENCES roles,
  permissioncode varchar(64) NOT NULL REFERENCES permissions,
  PRIMARY KEY (rolecode, permissioncode)
);
CREATE INDEX role_permissions_permission_idx ON role_permissions (permissioncode);

CREATE TABLE user_shops (
  usercode varchar(32) NOT NULL REFERENCES users ON DELETE CASCADE,
  shopcode varchar(32) NOT NULL REFERENCES shops,
  linkstatus varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (linkstatus IN ('ACTIVE','INACTIVE')),
  linkedat timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usercode, shopcode)
);
CREATE INDEX user_shops_shop_idx ON user_shops (shopcode, linkstatus);

CREATE TABLE user_facilities (
  usercode varchar(32) NOT NULL REFERENCES users ON DELETE CASCADE,
  facilitycode varchar(32) NOT NULL REFERENCES facilities,
  assignmenttype varchar(20) NOT NULL DEFAULT 'STAFF',
  assignmentstatus varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (assignmentstatus IN ('ACTIVE','INACTIVE')),
  validfrom timestamptz NOT NULL DEFAULT now(),
  validto timestamptz,
  PRIMARY KEY (usercode, facilitycode),
  CHECK (validto IS NULL OR validto >= validfrom)
);
CREATE INDEX user_facilities_facility_idx ON user_facilities (facilitycode, assignmentstatus);

CREATE TABLE user_service_areas (
  usercode varchar(32) NOT NULL REFERENCES users ON DELETE CASCADE,
  serviceareacode varchar(32) NOT NULL REFERENCES service_areas,
  assignmentstatus varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (assignmentstatus IN ('ACTIVE','INACTIVE')),
  validfrom timestamptz NOT NULL DEFAULT now(),
  validto timestamptz,
  PRIMARY KEY (usercode, serviceareacode),
  CHECK (validto IS NULL OR validto >= validfrom)
);
CREATE INDEX user_service_areas_area_idx ON user_service_areas (serviceareacode, assignmentstatus);

CREATE TABLE sessions (
  sessionid uuid PRIMARY KEY,
  usercode varchar(32) NOT NULL REFERENCES users ON DELETE CASCADE,
  createdat timestamptz NOT NULL DEFAULT now(),
  expiresat timestamptz NOT NULL,
  revokedat timestamptz
);
CREATE INDEX sessions_user_idx ON sessions (usercode);

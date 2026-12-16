CREATE TABLE cod_transactions (
  codtransactioncode varchar(32) PRIMARY KEY,
  shipmentcode varchar(32) NOT NULL UNIQUE REFERENCES shipments,
  deliverytaskcode varchar(32) NOT NULL REFERENCES delivery_tasks,
  deliveryattemptcode varchar(32) NOT NULL UNIQUE REFERENCES delivery_attempts,
  amountrequired bigint NOT NULL CHECK (amountrequired > 0),
  amountcollected bigint NOT NULL CHECK (amountcollected >= 0 AND amountcollected <= amountrequired),
  collectionmethod varchar(20) NOT NULL,
  collectedat timestamptz,
  shipperusercode varchar(32) NOT NULL REFERENCES users,
  collectionstatus varchar(24) NOT NULL CHECK (collectionstatus IN ('PENDING','COLLECTED','PARTIALLY_COLLECTED','NOT_COLLECTED','CANCELLED'))
);
CREATE INDEX cod_shipper_idx ON cod_transactions (shipperusercode, collectionstatus);

CREATE TABLE cash_handovers (
  cashhandovercode varchar(32) PRIMARY KEY,
  shipperusercode varchar(32) NOT NULL REFERENCES users,
  amountrequired bigint NOT NULL CHECK (amountrequired > 0),
  amountsubmitted bigint NOT NULL CHECK (amountsubmitted > 0),
  discrepancyamount bigint NOT NULL,
  submittedat timestamptz NOT NULL,
  confirmedbyusercode varchar(32) REFERENCES users,
  confirmedat timestamptz,
  handoverstatus varchar(16) NOT NULL CHECK (handoverstatus IN ('CREATED','SUBMITTED','CONFIRMED','DISCREPANCY','CLOSED')),
  CHECK (discrepancyamount = amountsubmitted - amountrequired),
  CHECK (handoverstatus NOT IN ('CONFIRMED','DISCREPANCY') OR confirmedbyusercode IS NOT NULL)
);
CREATE INDEX cash_handovers_shipper_idx ON cash_handovers (shipperusercode, handoverstatus, submittedat);

CREATE TABLE cash_handover_details (
  cashhandovercode varchar(32) NOT NULL REFERENCES cash_handovers,
  codtransactioncode varchar(32) NOT NULL REFERENCES cod_transactions,
  allocatedamount bigint NOT NULL CHECK (allocatedamount > 0),
  PRIMARY KEY (cashhandovercode, codtransactioncode)
);
CREATE INDEX cash_details_cod_idx ON cash_handover_details (codtransactioncode);

CREATE TABLE settlements (
  settlementcode varchar(32) PRIMARY KEY,
  shopcode varchar(32) NOT NULL REFERENCES shops,
  settlementperiod varchar(16) NOT NULL,
  settlementstatus varchar(20) NOT NULL CHECK (settlementstatus IN ('DRAFT','PENDING_APPROVAL','APPROVED','PAID','DISPUTED','CANCELLED')),
  totalcod bigint NOT NULL CHECK (totalcod >= 0),
  shippingfeedeductions bigint NOT NULL CHECK (shippingfeedeductions >= 0),
  returnfeedeductions bigint NOT NULL CHECK (returnfeedeductions >= 0),
  otherdeductions bigint NOT NULL CHECK (otherdeductions >= 0),
  feesdeductions bigint NOT NULL CHECK (feesdeductions >= 0),
  amountpayable bigint NOT NULL CHECK (amountpayable >= 0),
  shopreceivable bigint NOT NULL CHECK (shopreceivable >= 0),
  amountpaid bigint NOT NULL DEFAULT 0 CHECK (amountpaid >= 0),
  approvedbyusercode varchar(32) REFERENCES users,
  approvedat timestamptz,
  disputereason text,
  createdat timestamptz NOT NULL DEFAULT now(),
  CHECK (feesdeductions = shippingfeedeductions + returnfeedeductions + otherdeductions),
  CHECK (amountpayable = greatest(totalcod - feesdeductions, 0)),
  CHECK (shopreceivable = greatest(feesdeductions - totalcod, 0)),
  CHECK (amountpaid <= amountpayable)
);
CREATE INDEX settlements_shop_idx ON settlements (shopcode, settlementperiod, settlementstatus);

CREATE TABLE settlement_details (
  settlementcode varchar(32) NOT NULL REFERENCES settlements,
  shipmentcode varchar(32) NOT NULL REFERENCES shipments,
  codtransactioncode varchar(32) REFERENCES cod_transactions,
  codincludedamount bigint NOT NULL CHECK (codincludedamount >= 0),
  shippingfeededuction bigint NOT NULL CHECK (shippingfeededuction >= 0),
  returnfeededuction bigint NOT NULL CHECK (returnfeededuction >= 0),
  otherdeduction bigint NOT NULL CHECK (otherdeduction >= 0),
  includedamount bigint NOT NULL,
  PRIMARY KEY (settlementcode, shipmentcode),
  CHECK (includedamount = codincludedamount - shippingfeededuction - returnfeededuction - otherdeduction),
  CHECK (codtransactioncode IS NOT NULL OR codincludedamount = 0)
);
CREATE INDEX settlement_details_shipment_idx ON settlement_details (shipmentcode);

CREATE TABLE settlement_locks (
  shipmentcode varchar(32) PRIMARY KEY REFERENCES shipments,
  settlementcode varchar(32) NOT NULL REFERENCES settlements
);

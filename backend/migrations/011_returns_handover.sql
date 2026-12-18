ALTER TABLE return_requests ADD COLUMN cancelreason text NOT NULL DEFAULT '';
ALTER TABLE return_requests ADD COLUMN cancelledbyusercode varchar(32) REFERENCES users;
ALTER TABLE return_requests ADD COLUMN cancelledat timestamptz;
ALTER TABLE return_handovers ALTER COLUMN receivedbyname DROP NOT NULL;
ALTER TABLE return_handovers ALTER COLUMN handedoverbyusercode DROP NOT NULL;
ALTER TABLE return_handovers ALTER COLUMN handedoverat DROP NOT NULL;
ALTER TABLE return_handovers ADD COLUMN createdbyusercode varchar(32) REFERENCES users;
ALTER TABLE return_handovers ADD COLUMN createdat timestamptz;

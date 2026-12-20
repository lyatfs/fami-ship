import { query } from '../../db.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { action } from '../../lib/action.js';
import { parseListQuery } from '../../lib/list.js';
import { listCod, getCod } from './cod.js';
import { listCash, getCash, createCash, confirmCash } from './cash.js';
import { listSettlements, getSettlement, createSettlement, submitSettlement, approveSettlement, disputeSettlement } from './settlements.js';
import { markSettlementPaid, checkPayout } from './payouts.js';

const db = { query };
export const financeRoutes = securedRouter();

financeRoutes.get('/cod', requirePage('cod'), async (req, res) => res.json(await listCod(db, req.user, parseListQuery(req.query))));
financeRoutes.get('/cod/:code', requirePage('cod'), async (req, res) => res.json({ data: await getCod(db, req.user, req.params.code) }));

financeRoutes.get('/cash-handovers', requirePage('cash'), async (req, res) => res.json(await listCash(db, req.user, parseListQuery(req.query))));
financeRoutes.get('/cash-handovers/:code', requirePage('cash'), async (req, res) => res.json({ data: await getCash(db, req.user, req.params.code) }));
financeRoutes.post('/cash-handovers', requirePage('cash'), action('createCash', createCash, { idempotent: true }));
financeRoutes.post('/cash-handovers/:code/confirm', requirePage('cash'), action('confirmCash', confirmCash, { idempotent: true }));

financeRoutes.get('/settlements', requirePage('settlements'), async (req, res) => res.json(await listSettlements(db, req.user, parseListQuery(req.query))));
financeRoutes.get('/settlements/:code', requirePage('settlements'), async (req, res) => res.json({ data: await getSettlement(db, req.user, req.params.code) }));
financeRoutes.post('/settlements', requirePage('settlements'), action('createSettlement', createSettlement, { idempotent: true }));
financeRoutes.post('/settlements/:code/submit', requirePage('settlements'), action('submitSettlement', submitSettlement, { idempotent: true }));
financeRoutes.post('/settlements/:code/approve', requirePage('settlements'), action('approveSettlement', approveSettlement, { idempotent: true }));
financeRoutes.post('/settlements/:code/paid', requirePage('settlements'), action('markSettlementPaid', markSettlementPaid, { idempotent: true }));
financeRoutes.post('/settlements/:code/payout-check', requirePage('settlements'), action('checkPayout', checkPayout, { idempotent: true }));
financeRoutes.post('/settlements/:code/dispute', requirePage('settlements'), action('disputeSettlement', disputeSettlement, { idempotent: true }));

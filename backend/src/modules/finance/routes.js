import { query } from '../../db.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { action } from '../../lib/action.js';
import { parseListQuery } from '../../lib/list.js';
import { listCod, getCod } from './cod.js';
import { listCash, getCash, createCash, confirmCash } from './cash.js';
import { listSettlements, getSettlement, createSettlement, submitSettlement, approveSettlement, markSettlementPaid, disputeSettlement } from './settlements.js';

const db = { query };
export const financeRoutes = securedRouter();

financeRoutes.get('/cod', requirePage('cod'), async (req, res) => res.json(await listCod(db, req.user, parseListQuery(req.query))));
financeRoutes.get('/cod/:code', requirePage('cod'), async (req, res) => res.json({ data: await getCod(db, req.user, req.params.code) }));

financeRoutes.get('/cash-handovers', requirePage('cash'), async (req, res) => res.json(await listCash(db, req.user, parseListQuery(req.query))));
financeRoutes.get('/cash-handovers/:code', requirePage('cash'), async (req, res) => res.json({ data: await getCash(db, req.user, req.params.code) }));
financeRoutes.post('/cash-handovers', action('createCash', createCash, { idempotent: true }));
financeRoutes.post('/cash-handovers/:code/confirm', action('confirmCash', confirmCash, { idempotent: true }));

financeRoutes.get('/settlements', requirePage('settlements'), async (req, res) => res.json(await listSettlements(db, req.user, parseListQuery(req.query))));
financeRoutes.get('/settlements/:code', requirePage('settlements'), async (req, res) => res.json({ data: await getSettlement(db, req.user, req.params.code) }));
financeRoutes.post('/settlements', action('createSettlement', createSettlement, { idempotent: true }));
financeRoutes.post('/settlements/:code/submit', action('submitSettlement', submitSettlement));
financeRoutes.post('/settlements/:code/approve', action('approveSettlement', approveSettlement, { idempotent: true }));
financeRoutes.post('/settlements/:code/paid', action('markSettlementPaid', markSettlementPaid));
financeRoutes.post('/settlements/:code/dispute', action('disputeSettlement', disputeSettlement));

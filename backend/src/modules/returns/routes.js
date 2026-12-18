import { query } from '../../db.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { action } from '../../lib/action.js';
import { parseListQuery } from '../../lib/list.js';
import { listReturns, getReturn, createReturn, decideReturn, departReturn, receiveReturn, cancelReturn, createReturnHandover, confirmReturnHandover } from './service.js';

const db = { query };
export const returnRoutes = securedRouter();

returnRoutes.get('/returns', requirePage('returns'), async (req, res) => {
  res.json(await listReturns(db, req.user, parseListQuery(req.query)));
});
returnRoutes.get('/returns/:code', requirePage('returns'), async (req, res) => {
  res.json({ data: await getReturn(db, req.user, req.params.code) });
});
returnRoutes.post('/returns', action('createReturn', createReturn));
returnRoutes.post('/returns/:code/decide', action('decideReturn', decideReturn));
returnRoutes.post('/returns/:code/depart', action('departReturn', departReturn));
returnRoutes.post('/returns/:code/receive', action('receiveReturn', receiveReturn));
returnRoutes.post('/returns/:code/cancel', action('cancelReturn', cancelReturn));
returnRoutes.post('/returns/:code/handovers', action('createReturnHandover', createReturnHandover));
returnRoutes.post('/return-handovers/:code/confirm', action('confirmReturnHandover', confirmReturnHandover));

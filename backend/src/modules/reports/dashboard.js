import { reportScope, metrics, kpi, stockStates } from './reports.js';

function timeline(days, filters) {
  const from = filters.from || days[0]?.day, to = filters.to || days.at(-1)?.day;
  const monthly = !!(from && to && Date.parse(to) - Date.parse(from) > 31*86400000);
  const counts = new Map();
  for (const row of days) {
    const key = monthly ? row.day.slice(0,7) : row.day;
    counts.set(key,(counts.get(key) || 0) + row.count);
  }
  const series = [];
  if (from && to) {
    const cursor = new Date(monthly ? from.slice(0,7)+'-01' : from);
    while (cursor <= new Date(to) && series.length < 1000) {
      const day = cursor.toISOString().slice(0, monthly ? 7 : 10);
      series.push({ day, count:counts.get(day) || 0 });
      if (monthly) cursor.setUTCMonth(cursor.getUTCMonth()+1);
      else cursor.setUTCDate(cursor.getUTCDate()+1);
    }
  }
  return { series, monthly };
}

export async function dashboardData(db,user,filters) {
  const { cte, params, pages, bind } = await reportScope(db,user,filters);
  const picker = ['PICKUP','SHIPPER'].includes(user.role) ? ' AND t.assignedusercode='+bind(user.usercode) : '';
  const shipper = user.role === 'SHIPPER' ? ' AND t.shipperusercode='+bind(user.usercode) : '';
  const allowed = bind(pages);
  const { rows:[r] } = await db.query(`${cte},
    available AS (SELECT DISTINCT shopcode,shipmentstatus FROM shipments WHERE shipmentcode IN (SELECT shipmentcode FROM scope)),
    locations AS (SELECT facilitycode,facilityname FROM facilities WHERE facilitycode IN (SELECT currentfacilitycode FROM scope)),
    work(page,id,title,detail,status,time) AS (
      SELECT 'incidents',i.incidentcode,CASE WHEN i.blocksflow THEN 'Sự cố chặn luồng' ELSE 'Sự cố chưa đóng' END,i.parcelcode,i.incidentstatus,i.reportedat
        FROM incidents i JOIN selected USING(parcelcode) WHERE i.incidentstatus NOT IN ('RESOLVED','CLOSED')
      UNION ALL SELECT 'returns',a.returnrequestcode,CASE WHEN a.returnstatus='REQUESTED' THEN 'Yêu cầu hoàn chờ duyệt' ELSE 'Hàng hoàn cần xử lý' END,
        a.parcelcode,a.returnstatus,a.createdat FROM return_requests a JOIN selected USING(parcelcode) WHERE a.returnstatus IN ('REQUESTED','APPROVED','AT_RETURN_FACILITY')
      UNION ALL SELECT 'deliveries',t.deliverytaskcode,'Nhiệm vụ giao đang mở',t.parcelcode,t.taskstatus,t.assigneddate
        FROM delivery_tasks t JOIN selected USING(parcelcode) WHERE t.taskstatus IN ('ASSIGNED','IN_PROGRESS')${shipper}
      UNION ALL SELECT 'pickups',t.pickuptaskcode,'Nhiệm vụ lấy hàng',t.shipmentcode,t.taskstatus,t.scheduledpickuptime
        FROM pickup_tasks t WHERE (t.taskstatus IN ('ASSIGNED','IN_PROGRESS') OR (t.taskstatus='PICKED_UP' AND t.handoverstatus='PENDING'))${picker}
        AND EXISTS (SELECT 1 FROM pickup_task_parcels x JOIN selected USING(parcelcode) WHERE x.pickuptaskcode=t.pickuptaskcode)
      UNION ALL SELECT 'warehouse',r.warehousereceiptcode,'Sai lệch tiếp nhận',r.parcelcode,r.reconciliationresult,r.receivedat
        FROM warehouse_receipts r JOIN selected USING(parcelcode) WHERE r.reconciliationresult<>'MATCHED' AND r.resolvedat IS NULL
      UNION ALL SELECT 'cash',cashhandovercode,'Khoản nộp chờ xác nhận','COD của đơn đang lọc',handoverstatus,submittedat FROM cash
        WHERE handoverstatus IN ('SUBMITTED','DISCREPANCY')
      UNION ALL SELECT 'settlements',settlementcode,'Đợt đối soát đang mở',shopcode,settlementstatus,NULL FROM batches
        WHERE settlementstatus IN ('DRAFT','APPROVED','DISPUTED','PENDING_APPROVAL')
      UNION ALL SELECT 'shipments',shipmentcode,CASE WHEN parcelstatus='CREATED' THEN 'Vận đơn chờ lấy hàng' ELSE 'Kiện giao chưa thành công' END,
        parcelcode,parcelstatus,NULL FROM selected WHERE ${['DISPATCH','MANAGER','SHOP'].includes(user.role)} AND parcelstatus IN ('CREATED','DELIVERY_FAILED')
    ), allowed_work AS (SELECT * FROM work WHERE page=ANY(${allowed}::text[]))
    SELECT ${metrics},
      (SELECT json_agg(d) FROM (SELECT to_char(createddate AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD') AS day,count(*) AS count FROM orders GROUP BY 1 ORDER BY 1) d) days,
      (SELECT json_agg(d) FROM (SELECT shipmentstatus AS status,count(*) AS count FROM orders GROUP BY 1 ORDER BY 1) d) distribution,
      (SELECT json_agg(d) FROM (SELECT shopcode,shopname FROM shops WHERE shopcode IN (SELECT shopcode FROM available) ORDER BY shopcode) d) shops,
      (SELECT json_agg(d) FROM (SELECT * FROM locations ORDER BY facilitycode) d) facilities,
      (SELECT json_agg(DISTINCT shipmentstatus) FROM available) statuses,
      (SELECT json_agg(d) FROM (SELECT l.*,count(p.parcelcode) AS count FROM locations l LEFT JOIN selected p
        ON p.currentfacilitycode=l.facilitycode AND p.parcelstatus IN ${stockStates} GROUP BY l.facilitycode,l.facilityname ORDER BY l.facilitycode) d) stocks,
      (SELECT count(*) FROM allowed_work) AS workcount,
      (SELECT json_agg(d) FROM (SELECT * FROM allowed_work ORDER BY time DESC NULLS LAST,id,detail LIMIT 100) d) queue,
      (SELECT json_agg(d) FROM (SELECT e.shipmentcode,e.parcelcode,e.note,e.newstatus,e.occurredat FROM tracking_events e
        JOIN selected USING(parcelcode) ORDER BY e.occurredat DESC,e.trackingeventcode DESC LIMIT 6) d) activity,
      (SELECT coalesce(sum(amountcollected),0) FROM cod) collected,
      (SELECT coalesce(sum(allocated),0) FROM cash WHERE handoverstatus='CONFIRMED') confirmed,
      (SELECT coalesce(sum(allocated),0) FROM cash WHERE handoverstatus IN ('SUBMITTED','DISCREPANCY')) pending`,params);
  const cash = pages.includes('cash');
  return { metrics:kpi(r.metrics), ...timeline(r.days || [],filters), distribution:r.distribution || [],
    choices:{ shops:r.shops || [], facilities:r.facilities || [], statuses:r.statuses || [] },
    queue:r.queue || [], queueTotal:r.workcount, stocks:r.stocks || [], activity:r.activity || [],
    finance:pages.includes('cod') ? { collected:r.collected, confirmed:cash ? r.confirmed : null,
      pending:cash ? r.pending : null, unconfirmed:cash ? Math.max(0,r.collected-r.confirmed) : null } : null };
}

// Node: Data Cleaner and Optimizer
// Type: n8n-nodes-base.code

// Get data from all nodes
const ohlcvData = $('OHLCV → gives Price + Volume + CVD').first().json.history;
const oiData = $('Open Interest').first().json.history;
const frData = $('Funding Rates').first().json.history;
const liqData = $('Liquidations').first().json.history;

// Helper: round to n decimals
const round = (num, decimals) => {
  if (num === undefined || num === null) return 0;
  return Math.round(num * Math.pow(10, decimals)) / Math.pow(10, decimals);
};

// Create maps for fast lookup
const oiMap = new Map(oiData.map(d => [d.t, d]));
const frMap = new Map(frData.map(d => [d.t, d]));
const liqMap = new Map(liqData.map(d => [d.t, d]));

// Merge all data by timestamp
const mergedData = ohlcvData.map((item, index) => {
  const oi = oiMap.get(item.t) || {};
  const fr = frMap.get(item.t) || {};
  const liq = liqMap.get(item.t) || {};
  
  return {
    candle: index,
    timestamp: item.t,
    price_o: round(item.o, 1),
    price_h: round(item.h, 1),
    price_l: round(item.l, 1),
    price_c: round(item.c, 1),
    vol_total: round(item.v, 1),
    vol_buy: round(item.bv, 1),
    trades_total: round(item.tx, 1),
    trades_buy: round(item.btx, 1),
    delta: (2 * item.bv - item.v),
    oi_o: round(oi.o, 1),
    oi_h: round(oi.h, 1),
    oi_l: round(oi.l, 1),
    oi_c: round(oi.c, 1),
    fr_o: round(fr.o, 4),
    fr_h: round(fr.h, 4),
    fr_l: round(fr.l, 4),
    fr_c: round(fr.c, 4),
    liq_long: round(liq.l, 1),
    liq_short: round(liq.s, 1)
  };
});

// Calculate cumulative CVD
let cvdSum = 0;
mergedData.forEach(item => {
  cvdSum += item.delta;
  item.cvd = round(cvdSum, 1);
  delete item.delta;
  delete item.timestamp;
});

// Build CSV
const headers = 'candle,price_open,price_high,price_low,price_close,volume_total,volume_buy,trades_total,trades_buy,cvd_cumulative,open_interest_open,open_interest_high,open_interest_low,open_interest_close,funding_rate_open,funding_rate_high,funding_rate_low,funding_rate_close,liquidations_long,liquidations_short';

const rows = mergedData.map(item => [
  item.candle,
  item.price_o,
  item.price_h,
  item.price_l,
  item.price_c,
  item.vol_total,
  item.vol_buy,
  item.trades_total,
  item.trades_buy,
  item.cvd,
  item.oi_o,
  item.oi_h,
  item.oi_l,
  item.oi_c,
  item.fr_o,
  item.fr_h,
  item.fr_l,
  item.fr_c,
  item.liq_long,
  item.liq_short
].join(','));

const csv = [headers, ...rows].join('\n');

return [{ json: { csv } }];
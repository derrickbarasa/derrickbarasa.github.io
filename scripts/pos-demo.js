// Fills a fresh POS install with a demo restaurant through its own API: a menu with kitchen and bar stations
// and dish options, a floor of tables, a cashier, a morning of paid sales and a few tables still eating.
// Used by record-pos.js against a throwaway database; the backend must run with TRUST_PROXY=true.
const crypto = require('crypto');

async function seedPos(root) {
  const B = root + '/api/v1';
  const ip = `10.${crypto.randomInt(250)}.${crypto.randomInt(250)}.${crypto.randomInt(250)}`;
  const call = async (method, path, token, body) => {
    const res = await fetch(B + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(method !== 'GET' ? { 'Idempotency-Key': crypto.randomUUID() } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    if (res.status >= 400) throw new Error(`${method} ${path} ${res.status} ${JSON.stringify(json)}`);
    return json;
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const email = `owner-${Date.now()}@example.com`;
  const password = crypto.randomBytes(15).toString('base64url') + 'Aa1!';
  await call('POST', '/onboarding/signup', null, { businessName: 'Jikoni Grill', ownerName: 'Wanjiru Kamau', email, password, businessTypes: ['RESTAURANT', 'RETAIL'] });
  const owner = (await call('POST', '/auth/login', null, { identifier: email, password })).accessToken;
  await sleep(2500);
  const branchId = (await call('GET', '/branches', owner))[0].id;

  const cat = {};
  for (const [i, name] of ['Grill', 'Mains', 'Sides', 'Drinks'].entries()) cat[name] = (await call('POST', '/categories', owner, { name, sortOrder: i })).id;
  const menu = [
    ['Grill', 'Nyama choma 1/2 kg', 'NYAMA', 75000, 'KITCHEN'], ['Grill', 'Chicken wings', 'WINGS', 65000, 'KITCHEN'], ['Grill', 'Mbuzi ribs', 'RIBS', 90000, 'KITCHEN'],
    ['Mains', 'Beef burger', 'BURGER', 85000, 'KITCHEN'], ['Mains', 'Chicken pilau', 'PILAU', 55000, 'KITCHEN'], ['Mains', 'Fish fillet', 'FISH', 95000, 'KITCHEN'],
    ['Sides', 'Ugali', 'UGALI', 15000, 'KITCHEN'], ['Sides', 'Chips masala', 'CHIPS', 35000, 'KITCHEN'], ['Sides', 'Kachumbari', 'KACH', 10000, 'KITCHEN'],
    ['Drinks', 'Tusker 500 ml', 'TUSKER', 30000, 'BAR'], ['Drinks', 'Dawa cocktail', 'DAWA', 55000, 'BAR'], ['Drinks', 'Passion juice', 'PASSION', 20000, 'BAR'],
    ['Drinks', 'Soda 500 ml', 'SODA', 10000, 'BAR'], ['Drinks', 'Chai', 'CHAI', 8000, 'BAR'],
  ];
  const item = {};
  for (const [c, name, sku, price, station] of menu) {
    item[sku] = (await call('POST', '/items', owner, { type: 'MENU_ITEM', name, sku, price, cost: Math.round(price * 0.45), trackStock: false, categoryId: cat[c], station })).id;
  }
  const doneness = await call('POST', '/modifier-groups', owner, { name: 'Cooked', minSelect: 1, maxSelect: 1, modifiers: [{ name: 'Medium', priceDelta: 0 }, { name: 'Well done', priceDelta: 0 }] });
  const extras = await call('POST', '/modifier-groups', owner, { name: 'Extras', minSelect: 0, maxSelect: 3, modifiers: [{ name: 'Cheese', priceDelta: 10000 }, { name: 'Egg', priceDelta: 5000 }, { name: 'No onions', priceDelta: 0 }] });
  for (const sku of ['NYAMA', 'RIBS']) await call('POST', `/items/${item[sku]}/modifier-groups`, owner, { groupIds: [doneness.id] });
  await call('POST', `/items/${item.BURGER}/modifier-groups`, owner, { groupIds: [doneness.id, extras.id] });

  const floor = await call('POST', '/floors', owner, { name: 'Main floor', branchId });
  const tables = [];
  for (let i = 1; i <= 8; i++) tables.push(await call('POST', '/tables', owner, { floorId: floor.id, name: 'T' + i, seats: i % 3 === 0 ? 6 : 4, posX: 120 + ((i - 1) % 4) * 170, posY: i <= 4 ? 100 : 280 }));

  const roles = await call('GET', '/roles', owner);
  const cashierRole = roles.find(r => r.name === 'Cashier').id;
  const staff = async name => call('POST', '/users', owner, { name, phone: '07' + String(crypto.randomInt(1e8)).padStart(8, '0'), pin: '1234', roleId: cashierRole, branchIds: [branchId] });
  // Amina is left free for the recording; Otieno rang up the morning and is still serving the tables.
  await staff('Amina');
  const waiter = await staff('Otieno');
  for (const [name, phone] of [['Brian Otieno', '0722000111'], ['Grace Wambui', '0733000222'], ['Kevin Mutua', '0711000333']]) await call('POST', '/customers', owner, { name, phone });

  // A morning of sales from a back-office terminal, so reports and the dashboard have something to show.
  const terminal = await call('POST', '/terminals/register', owner, { name: 'Counter', deviceId: 'demo-' + crypto.randomUUID(), branchId });
  const cash = (await call('POST', '/auth/pin-login', terminal.terminalToken, { userId: waiter.id, pin: '1234' })).accessToken;
  await call('POST', '/shifts/open', cash, { openingFloat: 500000 });
  const lines = async (order, list) => { for (const [sku, quantity] of list) await call('POST', `/orders/${order.id}/items`, cash, { itemId: item[sku], quantity, ...(['NYAMA', 'RIBS', 'BURGER'].includes(sku) ? { modifierIds: [doneness.modifiers?.[0]?.id].filter(Boolean) } : {}) }); };
  const baskets = [
    [['NYAMA', 1], ['UGALI', 2], ['KACH', 1], ['TUSKER', 2]], [['BURGER', 1], ['CHIPS', 1], ['SODA', 1]], [['PILAU', 2], ['PASSION', 2]],
    [['WINGS', 1], ['DAWA', 2]], [['FISH', 1], ['UGALI', 1], ['CHAI', 1]], [['RIBS', 1], ['CHIPS', 1], ['TUSKER', 3]],
    [['CHAI', 4]], [['PILAU', 1], ['SODA', 1]], [['BURGER', 2], ['CHIPS', 2], ['PASSION', 2]], [['NYAMA', 2], ['UGALI', 3], ['KACH', 2], ['TUSKER', 4]],
  ];
  for (const basket of baskets) {
    const order = await call('POST', '/orders', cash, { branchId });
    await lines(order, basket);
    const { total } = await call('POST', `/orders/${order.id}/checkout`, cash);
    await call('POST', `/orders/${order.id}/payments`, cash, { method: 'CASH', tendered: total });
  }
  // Three tables still eating, their dishes on the kitchen and bar screens.
  for (const [t, basket] of [[0, [['NYAMA', 1], ['UGALI', 2], ['TUSKER', 2]]], [2, [['BURGER', 2], ['CHIPS', 2], ['DAWA', 2]]], [5, [['FISH', 1], ['PILAU', 1], ['PASSION', 2]]]]) {
    const order = await call('POST', '/orders', cash, { branchId });
    await call('POST', `/orders/${order.id}/assign-table`, cash, { tableId: tables[t].id });
    await lines(order, basket);
    await call('POST', `/orders/${order.id}/send-to-kitchen`, cash, {});
  }
  // The first table's dishes are ready and the second table's are cooking, so the kitchen board has all three columns.
  const tickets = (await call('GET', `/kitchen/tickets?branchId=${branchId}`, cash)).sort((a, b) => a.number - b.number);
  for (const [i, steps] of [[0, ['PREPARING', 'READY']], [1, ['PREPARING', 'READY']], [2, ['PREPARING']], [3, ['PREPARING']]]) {
    for (const status of steps) if (tickets[i]) await call('PUT', `/kitchen/tickets/${tickets[i].id}/status`, cash, { status });
  }
  return { email, password, branchId, cashier: 'Amina', pin: '1234' };
}

module.exports = { seedPos };

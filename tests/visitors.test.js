// The dev page's Online tab: what the presence Worker notes about each open copy of the site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tagRequest, visitorFrom, summarize, countPeople, describeUA, networkOf, isStale, STALE_MS, VISITOR_HEADERS } from '../worker/presence/src/visitors.js';

const UA = {
  chromeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  chromeIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
  edgeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  firefoxMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.1; rv:132.0) Gecko/20100101 Firefox/132.0',
  chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

test('browser and device labels', () => {
  assert.equal(describeUA(UA.chromeWin), 'Chrome on Windows');
  assert.equal(describeUA(UA.safariIphone), 'Safari on iPhone');
  assert.equal(describeUA(UA.chromeIphone), 'Chrome on iPhone');
  assert.equal(describeUA(UA.edgeWin), 'Edge on Windows');
  assert.equal(describeUA(UA.firefoxMac), 'Firefox on Mac');
  assert.equal(describeUA(UA.chromebook), 'Chrome on Chromebook');
  assert.equal(describeUA(''), '');
});

test('the outer Worker sets the IP and location, overwriting any the visitor sent', () => {
  const req = new Request('https://w/online?d=ABCDEFGHJKLMNPQRSTUV22&a=<script>', { headers: { 'cf-connecting-ip': '203.0.113.7', [VISITOR_HEADERS.ip]: '1.1.1.1', [VISITOR_HEADERS.relay]: '1', 'user-agent': UA.chromeWin } });
  Object.defineProperty(req, 'cf', { value: { country: 'US', region: 'California', city: 'Irvine', asn: 7922 } });
  const tagged = tagRequest(req);
  const v = visitorFrom(tagged, 1000);
  assert.deepEqual(v, { ip: '203.0.113.7', country: 'US', region: 'California', city: 'Irvine', relay: false, device: 'Chrome on Windows', id: 'ABCDEFGHJKLMNPQRSTUV22', acct: '', since: 1000 });
});

test('a privacy relay is known by its network', () => {
  for (const [asn, relay] of [[13335, true], [36183, true], [7922, false], [undefined, false]]) {
    const req = new Request('https://w/online', { headers: { 'cf-connecting-ip': '2a09:bac2:12c7:1187::1bf:c0' } });
    Object.defineProperty(req, 'cf', { value: { asn } });
    assert.equal(visitorFrom(tagRequest(req)).relay, relay);
  }
});

// The owner's screenshot (2027-01-01): one iPhone on iCloud Private Relay with four addresses, and a computer at home.
const phone = ip => ({ ip, relay: true, id: 'phone', device: 'Safari on iPhone', city: 'Creston', since: 1000 });
const four = ['2a09:bac2:12c7:1187::1bf:c0', '2a09:bac2:12c0:3141::4e8:d1', '2a09:bac2:12c3:1846::26b:cb', '2a09:bac3:12c3:1187::1bf:cd'].map(phone);
const home = { ip: '2605:a601:a7c3:400:506a:3c77:b1a4:9159', id: 'pc', device: 'Chrome on Windows', since: 500 };

test('one phone whose address keeps changing is one person', () => {
  assert.equal(countPeople(four), 1);
  assert.equal(countPeople([...four, home]), 2);
  // signed in to the same account on both: one person
  assert.equal(countPeople([...four, home].map(v => ({ ...v, acct: 'toby' }))), 1);
});

test('people who share a relay address stay apart; old pages without an ID count by address', () => {
  assert.equal(countPeople([phone('2a09:bac2::1'), { ...phone('2a09:bac2::1'), id: 'other' }]), 2);
  assert.equal(countPeople([{ ip: '2a09:bac2::1', relay: true }, { ip: '2a09:bac2::1', relay: true }, { ip: '2a09:bac2::2', relay: true }]), 2);
});

test('one network is one person: an IPv4 address, or the first half of an IPv6 one', () => {
  assert.equal(countPeople([]), 0);
  assert.equal(countPeople([{ ip: '203.0.113.7', id: 'a' }, { ip: '203.0.113.7', id: 'b' }, { ip: '198.51.100.2', id: 'c' }]), 2);
  assert.equal(countPeople([home, { ip: '2605:a601:a7c3:0400::12', id: 'laptop' }]), 1);
  assert.equal(countPeople([home, { ip: '2605:a601:a7c3:401::12', id: 'laptop' }]), 2);
  assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0');
  assert.equal(networkOf('::1'), '0:0:0:0');
  // a phone that went from Wi-Fi to cellular joins the two
  assert.equal(countPeople([{ ip: '1.1.1.1', id: 'pc' }, { ip: '2.2.2.2', id: 'phone' }, { ip: '1.1.1.1', id: 'phone' }]), 1);
  // sockets with nothing noted each count on their own
  assert.equal(countPeople([null, {}, { ip: '' }, { ip: '198.51.100.2' }]), 4);
});

test('a socket that stopped pinging is stale', () => {
  const now = 1e9;
  assert.equal(isStale({ since: now - 1000 }, null, now), false);
  assert.equal(isStale({ since: now - STALE_MS - 1 }, null, now), true);
  assert.equal(isStale({ since: now - 1e7 }, now - 60000, now), false);
  assert.equal(isStale({ since: now - 1e7 }, now - STALE_MS - 1, now), true);
});

test('the list has one entry per person, longest-connected first, and says which is you', () => {
  const s = summarize([...four, home, null], 9000, { id: 'phone', acct: '' });
  assert.equal(s.online, 6);
  assert.equal(s.people, 3);
  assert.deepEqual(s.visitors.map(v => [v.devices.join(), v.tabs, v.you]), [['Chrome on Windows', 1, false], ['Safari on iPhone', 4, true], ['', 1, false]]);
  assert.equal(s.visitors[1].addresses.length, 4);
  assert.ok(s.visitors[1].addresses.every(a => a.relay));
  assert.equal(s.visitors[1].since, 1000);
  assert.ok(!JSON.stringify(s).includes('"phone"'), 'IDs are not sent');
});

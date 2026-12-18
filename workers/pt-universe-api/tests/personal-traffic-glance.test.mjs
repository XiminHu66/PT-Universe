import assert from 'node:assert/strict'
import {deriveRoadGlance} from '../src/personal-traffic-glance.mjs'
import {weekend} from '../src/personal-traffic.mjs'
const now=Date.parse('2026-12-18T20:28:50Z'),w=weekend(now)
const row=(road,title,direction='Northbound',kind='closure')=>({road,title,direction,kind,updatedAt:now})
const set=[
 row('I-405','The northbound I-405 off-ramp to Northeast 85th Street will be closed overnight from 11 p.m. Friday, Dec. 18 – 7 a.m. Saturday, Dec. 19.'),
 row('I-90','The eastbound I-90 off-ramp to Factoria Boulevard will be closed overnight from 9 p.m. – 7 a.m., starting the night of Friday, Dec. 18 to the morning of Saturday, Dec. 19.','Eastbound'),
 row('I-5','Sound Transit will close two right lanes on northbound I-5 between Northeast 130th Street and Northeast 145th Street from 10 p.m. Saturday, Dec. 19 to 7 a.m. Sunday, Dec. 20. The Northeast 130th Street off-ramp will also close.'),
 row('SR-520','There is a full closure of westbound SR-520 across the Floating Bridge.','Westbound'),
 row('SR-99','All lanes of the SR-99 off-ramp will close.','Southbound')
]
const {routes,other}=deriveRoadGlance(set,w,now)
assert.deepEqual(routes.map(x=>[x.road,x.kind,x.direction,x.segment,x.timingLabel]),[
 ['I-405','ramp','NB','NE 85th','周五 23:00'],
 ['I-90','ramp','EB','Factoria Blvd','周五 21:00'],
 ['I-5','lane','NB','NE 130th–145th','周六 22:00']
])
assert.equal(other.road,'SR-520')
assert.equal(deriveRoadGlance([set[4]],w,now).other,null)
assert.equal(deriveRoadGlance([],w,now).routes[0].kind,'none')
assert.equal(deriveRoadGlance([],w,now,{partial:true}).routes[0].kind,'unknown')
assert.equal(deriveRoadGlance([row('I-405','The northbound I-405 off-ramp to Northeast 85th Street will be closed nightly from 11 p.m. Friday, Dec. 18 to 7 a.m. Saturday, Dec. 19.')],w,now).routes[0].timingLabel,null)
assert.equal(deriveRoadGlance([row('I-405','The northbound I-405 off-ramp to Northeast 85th Street will be closed from 11 p.m. Thursday, Dec. 18 to 7 a.m. Saturday, Dec. 19.')],w,now).routes[0].timingLabel,null)
assert.equal(deriveRoadGlance([set[0]],w,Date.parse('2026-12-19T16:00:00Z')).routes[0].kind,'none')
assert.equal(deriveRoadGlance([...set,row('I-405','All northbound lanes of I-405 are closed.')],w,now).routes[0].kind,'full')
console.log('PASS WSDOT lane vs ramp vs mainline, priority, segment & Pacific start, no false green, no expired/fabricated time, other-road exception only')

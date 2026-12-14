// Reviewed local prompts. Keys and meanings are stable within a version.
// None of these fields are sent to the partner or included in signed receipts.
function resource(choice, options, check, count, issue) {
  return {version:1, choice, options, check, count, issue};
}

export const workflows = {
  pantry_boxes: resource('Packing arrangement', {packed:'Prepacked boxes', onsite:'Pack at pickup'},
    'Confirm the box count and loading point with the pantry.', 'Boxes handed over', 'Packing delay'),
  produce: resource('Weighing point', {grower:'At harvest', pantry:'At the pantry'},
    'Agree on a scale and how to exclude container weight.', 'Whole kilograms weighed', 'Weight difference'),
  prepared_meals: resource('Meal handoff', {kitchen:'Kitchen pickup', delivery:'Delivery to host'},
    'Confirm packaging and handling arrangements with the kitchen.', 'Meal portions handed over', 'Handling concern'),

  'housing:emergency_bed': resource('Intake route', {desk:'Intake desk', outreach:'Outreach referral'},
    'Verify the intake cutoff and referral route with the shelter.', 'Beds reviewed by intake', 'Intake closed'),
  'housing:transitional_unit': resource('Referral route', {direct:'Provider review', coordinated:'Coordinated referral'},
    'Confirm the unit review window and who follows up privately.', 'Units reviewed by provider', 'Unit unavailable'),

  'mobility:ride': resource('Ride plan', {direct:'Direct ride', shared:'Shared ride'},
    'Confirm driver availability and pickup arrangements privately.', 'Seats used', 'Driver unavailable'),
  'mobility:accessible_ride': resource('Boarding arrangement', {lift:'Lift', ramp:'Ramp', level:'Level boarding'},
    'Confirm boarding access and vehicle compatibility with dispatch.', 'Accessible seats used', 'Access mismatch'),
  'mobility:delivery': resource('Parcel route', {direct:'Direct delivery', relay:'Transfer at hub'},
    'Confirm parcel limits and the receiving window with dispatch.', 'Parcels delivered', 'Delivery missed'),

  'health:clinic': resource('Walk-in intake', {queue:'On-site queue', callback:'Clinic callback'},
    'Check the walk-in cutoff and intake channel with clinic staff.', 'Visit slots reviewed', 'Intake paused'),
  'health:appointment': resource('Scheduling route', {desk:'Scheduling desk', portal:'Provider portal'},
    'Verify the appointment window with the provider outside CivicMesh.', 'Slots reviewed by scheduling', 'Schedule changed'),
  'health:referral': resource('Review route', {office:'Provider office', network:'Referral network'},
    'Verify the receiving team and private referral channel.', 'Referral reviews returned', 'Review deferred'),

  'goods:furniture': resource('Loading arrangement', {curb:'Curbside', dock:'Loading dock', indoor:'Indoor collection'},
    'Check dimensions, access and lifting arrangements with the donor.', 'Furniture items transferred', 'Loading mismatch'),
  'goods:clothing': resource('Bundle preparation', {sorted:'Sorted bundles', mixed:'Mixed bundles'},
    'Confirm bundle sizes and condition with the recipient.', 'Bundles transferred', 'Sorting mismatch'),
  'goods:equipment': resource('Equipment review', {tested:'Tested by donor', inspect:'Inspect at pickup'},
    'Confirm condition and included accessories before handoff.', 'Equipment items transferred', 'Missing parts'),
  'goods:supplies': resource('Kit preparation', {assembled:'Assembled kits', assemble:'Assemble at pickup'},
    'Verify the kit contents against the requested supplies.', 'Kits transferred', 'Incomplete kit'),

  'skills:expertise': resource('Mentoring format', {individual:'One mentor', team:'Mentor team'},
    'Confirm the topic and available mentor hours.', 'Mentoring hours delivered', 'Mentor unavailable'),
  'skills:professional': resource('Service arrangement', {individual:'One professional', team:'Service team'},
    'Verify qualifications and agree on the service scope privately.', 'Service hours delivered', 'Scope mismatch'),
  'skills:time': resource('Shift coverage', {individual:'One volunteer', team:'Volunteer team'},
    'Confirm tasks, supervision and shift times.', 'Volunteer hours worked', 'Shift unfilled'),

  'spaces:room': resource('Room setup', {seated:'Seated', open:'Open floor'},
    'Confirm access, occupancy limits and setup time with the host.', 'Room slots used', 'Room unavailable'),
  'spaces:kitchen': resource('Kitchen use', {prep:'Preparation', cooking:'Cooking', packing:'Packing'},
    'Verify equipment access and include cleanup in the booking.', 'Kitchen slots used', 'Equipment unavailable'),
  'spaces:classroom': resource('Classroom setup', {lecture:'Lecture', workshop:'Workshop'},
    'Check seating and teaching equipment with the host.', 'Classroom slots used', 'Setup changed'),
  'spaces:temporary': resource('Facility setup', {indoor:'Indoor', outdoor:'Outdoor'},
    'Check setup, site access and teardown times with the operator.', 'Facility slots used', 'Site closed'),

  'resilience:supplies': resource('Distribution route', {hub:'Hub pickup', field:'Field distribution'},
    'Verify kit contents and the current distribution point.', 'Kits distributed', 'Stock changed'),
  'resilience:cooling': resource('Cooling center entry', {walkin:'Walk-in', arranged:'Arranged arrival'},
    'Recheck opening hours, entry access and seat availability with the site.', 'Cooling seats used', 'Center closed'),
  'resilience:charging': resource('Charging access', {station:'Fixed station', mobile:'Mobile station'},
    'Recheck port compatibility and operating hours with the site.', 'Charging ports used', 'Power unavailable'),

  'gather:dinner': resource('Dinner seating', {assigned:'Assigned tables', open:'Open seating'},
    'Confirm the seating window and guest count with the host.', 'Dinner seats used', 'Guest count changed'),
  'gather:event': resource('Entry arrangement', {checkin:'Host check-in', open:'Open entry'},
    'Verify entry times and group capacity with the organizer.', 'Event seats used', 'Attendance changed'),
  'gather:meal': resource('Meal service', {onsite:'Eat on site', takeaway:'Takeaway'},
    'Confirm portion counts and the serving window with the host.', 'Portions served', 'Portion shortage'),

  'exchange:limited': resource('Collection method', {pickup:'Pickup', delivery:'Delivery'},
    'Verify the offer cutoff and handoff terms with the owner.', 'Lots exchanged', 'Cutoff missed'),
  'exchange:group_purchase': resource('Share distribution', {group:'Group pickup', separate:'Individual pickup'},
    'Check the minimum order and closing time with the organizer. Keep payments separate.', 'Shares distributed', 'Minimum unmet'),
  'exchange:surplus': resource('Surplus transfer', {whole:'Whole lots', repack:'Repacked lots'},
    'Verify lot contents, condition and collection terms.', 'Surplus lots transferred', 'Condition changed')
};

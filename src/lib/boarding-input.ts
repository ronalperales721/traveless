const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function boardingInput(value: unknown) {
  if (!value || typeof value!=="object" || Array.isArray(value) || Object.keys(value).length!==2 ||
    !("departure_id" in value) || typeof value.departure_id!=="string" || !uuid.test(value.departure_id) ||
    !("events" in value) || !Array.isArray(value.events) || value.events.length<1 || value.events.length>100) return null;
  const events: {event_id:string;ticket_code:string}[]=[];
  for(const event of value.events) {
    if (!event || typeof event!=="object" || Array.isArray(event) || Object.keys(event).length!==2 ||
      typeof event.event_id!=="string" || !uuid.test(event.event_id) ||
      typeof event.ticket_code!=="string" || !uuid.test(event.ticket_code)) return null;
    events.push({event_id:event.event_id,ticket_code:event.ticket_code});
  }
  return {departure_id:value.departure_id,events};
}

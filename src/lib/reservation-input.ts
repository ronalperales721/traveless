export const MAX_PASSENGERS_PER_BOOKING = 8;

export function reservationInput(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== 3 ||
    !("departure_id" in value) ||
    !("passengers" in value) ||
    !("operation_key" in value)
  ) {
    return null;
  }
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if (
    typeof value.departure_id !== "string" ||
    !uuid.test(value.departure_id) ||
    typeof value.operation_key !== "string" ||
    !uuid.test(value.operation_key) ||
    typeof value.passengers !== "number" ||
    !Number.isInteger(value.passengers) ||
    value.passengers < 1 ||
    value.passengers > MAX_PASSENGERS_PER_BOOKING
  ) {
    return null;
  }
  return {
    departure_id: value.departure_id,
    passengers: value.passengers,
    operation_key: value.operation_key,
  };
}

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function completionInput(value: unknown) {
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==1 ||
    !('departure_id' in value) || typeof value.departure_id!=='string' || !uuid.test(value.departure_id)) return null;
  return {departure_id:value.departure_id};
}
export function reviewInput(value: unknown) {
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==3 ||
    !('reservation_id' in value) || typeof value.reservation_id!=='string' || !uuid.test(value.reservation_id) ||
    !('rating' in value) || typeof value.rating!=='number' || !Number.isInteger(value.rating) || value.rating<1 || value.rating>5 ||
    !('comment' in value) || typeof value.comment!=='string' || value.comment.includes('\u0000') || [...value.comment].length>2000) return null;
  return {reservation_id:value.reservation_id,rating:value.rating,comment:value.comment};
}

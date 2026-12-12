// Add a shared thesis locally without overwriting an existing record.
export function addSharedThesis(items, thesis, sameThesis) {
  if (!thesis || !thesis.id || !thesis.symbol || !Array.isArray(items)) return items
  if (items.some(item => item.id === thesis.id || sameThesis(item, thesis))) return items
  return [thesis, ...items]
}

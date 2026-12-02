// Who made a record, shown in the details popups as just "Admin" or "Staff".
// `role` is the `recorded_by_role` the server sends with every sale, purchase and damaged item.
export function recordedBy(role) {
  return role === "admin" ? "Admin" : "Staff";
}

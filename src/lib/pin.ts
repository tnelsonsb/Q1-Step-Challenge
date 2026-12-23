export const PIN_RULE = "Choose 6 digits that are not all the same or in a row, like 123456.";

/** Same rule as trail_private.pin_ok in the database. */
export function pinOk(pin: string) {
  return /^\d{6}$/.test(pin) && !/^(.)\1*$/.test(pin) && !"01234567890".includes(pin) && !"09876543210".includes(pin);
}

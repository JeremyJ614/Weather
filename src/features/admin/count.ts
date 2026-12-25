/** Tells the admin's tabs that something was read or cleared, so their numbers are asked again. */
export const COUNT = "sswx-admin-count";
export const recount = () => dispatchEvent(new Event(COUNT));

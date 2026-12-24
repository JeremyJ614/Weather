/** Says that something was just done that can earn a badge, so the check happens now. */
export const EARNED = "sswx:earned";
export const earned = () => dispatchEvent(new Event(EARNED));

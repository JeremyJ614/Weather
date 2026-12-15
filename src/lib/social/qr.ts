/**
 * QR code for https://weather.sswx.space/join as 29 rows of 29 modules (bit 28 is the left module,
 * 1 is dark). Precomputed and decoded back to the address when it was made, so the page ships no
 * QR library. Rebuild it only if the join address changes.
 */
export const JOIN_URL = "https://weather.sswx.space/join";
export const JOIN_QR: readonly number[] = [
  0x1fc4427f, 0x10461941, 0x17456e5d, 0x1749975d, 0x174e045d, 0x105d3341,
  0x1fd5557f, 0x8bf00, 0x12d652a0, 0x406b8c9, 0xbe3ef5e, 0x191897a6, 0xfd36aeb,
  0x1392fb80, 0xe62c9df, 0x1f822d2a, 0x17ef8e82, 0xe8ff869, 0x164e7873,
  0x3a14e83, 0x16c831f4, 0x1f6117, 0x1fc50d52, 0x1059511d, 0x174239f2,
  0x175983fd, 0x174e001d, 0x104a2d52, 0x1fde6972,
];

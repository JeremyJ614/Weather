/**
 * QR code for https://weather.sswx.space/join as 29 rows of 29 modules (bit 28 is the left module,
 * 1 is dark). Precomputed and decoded back to the address when it was made, so the page ships no
 * QR library. Rebuild it only if the join address changes.
 */
/** QR code for https://weather.sswx.space/radar-model-runs (33 × 33, "1" is dark), made with segno. */
export const RADAR_URL = "https://weather.sswx.space/radar-model-runs";
export const RADAR_QR: readonly string[] = [
  0x1fcad0c7f, 0x105f8b541, 0x1741bd95d, 0x1753c3b5d, 0x17590d85d, 0x104014341,
  0x1fd55557f, 0x1213400, 0xbd1aa1da, 0x725b3a1c, 0x9e89df5f, 0x1f34886a7,
  0x176ccd763, 0x3a22b22c, 0x10783747c, 0x2a65b6b5, 0xffe980f8, 0x12339fcd5,
  0x17e54aaed, 0x100b7c59d, 0x19d1b31aa, 0x15ae32a38, 0x1461c16c3, 0x1125676d7,
  0x1c4a281f2, 0x1e9c516, 0x1fc747754, 0x105f8b71d, 0x1755257f1, 0x175b871ad,
  0x1746c65bb, 0x105c5243f, 0x1fc7e3330,
].map((n) => n.toString(2).padStart(33, "0"));

export const JOIN_URL = "https://weather.sswx.space/join";
export const JOIN_QR: readonly number[] = [
  0x1fc4427f, 0x10461941, 0x17456e5d, 0x1749975d, 0x174e045d, 0x105d3341,
  0x1fd5557f, 0x8bf00, 0x12d652a0, 0x406b8c9, 0xbe3ef5e, 0x191897a6, 0xfd36aeb,
  0x1392fb80, 0xe62c9df, 0x1f822d2a, 0x17ef8e82, 0xe8ff869, 0x164e7873,
  0x3a14e83, 0x16c831f4, 0x1f6117, 0x1fc50d52, 0x1059511d, 0x174239f2,
  0x175983fd, 0x174e001d, 0x104a2d52, 0x1fde6972,
];

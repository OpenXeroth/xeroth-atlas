// Fiat is a test reference only. Keep ledger quantities exact even above JavaScript's safe integer limit.
export function fiatDisplay(micro, rate, currency, locale = "en") {
  if (!/^\d{1,24}(\.\d{1,24})?$/.test(rate) || !/^\d+$/.test(micro))
    throw Error("Invalid FX observation");
  const [whole, fraction = ""] = rate.split(".");
  const format = new Intl.NumberFormat(locale, { style: "currency", currency });
  const minor = format.resolvedOptions().maximumFractionDigits;
  const denominator = 10n ** BigInt(fraction.length + 6);
  const numerator =
    BigInt(micro) * BigInt(whole + fraction) * 10n ** BigInt(minor);
  const rounded = (numerator + denominator / 2n) / denominator;
  const tiny = numerator > 0n && rounded === 0n;
  const cents = tiny ? 1n : rounded,
    factor = 10n ** BigInt(minor);
  const decimals = new Intl.NumberFormat(locale, {
    useGrouping: false,
    minimumIntegerDigits: Math.max(1, minor),
  });
  const parts = format.formatToParts(cents / factor);
  return (
    (tiny ? "<" : "") +
    parts
      .map((p) =>
        p.type === "fraction" ? decimals.format(cents % factor) : p.value,
      )
      .join("")
  );
}

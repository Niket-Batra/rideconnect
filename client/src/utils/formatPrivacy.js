export function maskPhone(phone) {
  if (!phone) return "+91 98••• ••210";
  const str = String(phone).trim();
  const digits = str.replace(/\D/g, "");
  if (digits.length < 6) return str;
  const firstTwo = digits.slice(-10, -8) || digits.slice(0, 2);
  const lastThree = digits.slice(-3);
  return `+91 ${firstTwo}••• ••${lastThree}`;
}

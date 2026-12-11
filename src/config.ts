// ضع هنا رابط تطبيق Apps Script بعد نشره. اتركه فارغًا لتشغيل المنصة في الوضع التجريبي.
// SECRET_KEY: إن كان المستودع عامًا فاتركه فارغًا، وستطلبه المنصة مرة واحدة وتحفظه في جهازك.
export const CONFIG = {
  SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwGKYdIbdqw08ePjYrp6JBMp-Ld2602fZFd7rzB7WZCegQer0vAoqphW6K-4rKBK8Cm/exec',
  SECRET_KEY: '',
};

export const PILLARS = [
  { id: 'ibada', name: 'عبادة الله', short: 'العبادة' },
  { id: 'ilm', name: 'العلم الشرعي', short: 'العلم' },
  { id: 'rahm', name: 'صلة الرحم', short: 'الرحم' },
  { id: 'rizq', name: 'الرزق والمال', short: 'الرزق' },
  { id: 'sihha', name: 'الصحة', short: 'الصحة' },
  { id: 'eng', name: 'الإنجليزية', short: 'الإنجليزية' },
] as const;

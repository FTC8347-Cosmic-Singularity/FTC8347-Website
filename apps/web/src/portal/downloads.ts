export function saveFile(filename: string, source: string) {
  const csv = filename.endsWith('.csv');
  const file = new Blob([csv ? '\ufeff' : '', source, source.endsWith('\n') ? '' : '\n'], {
    type: filename.endsWith('.dxf')
      ? 'application/dxf'
      : csv
        ? 'text/csv;charset=utf-8'
        : 'text/plain;charset=utf-8',
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export const downloadableBlock = /^`{3}([\w-]+\.(?:java|scad|csv|md|txt|stl))\n([\s\S]*?)\n`{3}$/m;

export function isFeishuLink(value?: string) {
  if (!value || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && /(^|\.)feishu\.cn$/.test(url.hostname);
}

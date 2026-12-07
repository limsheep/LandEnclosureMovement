/**
 * 一键导出 Excel：先测生成器（能不能被 Excel 打开、内容对不对），
 * 再测后台接口（鉴权、文件名、筛选条件跟着导出走）。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildXlsx, columnName, escapeXml, readZipEntry, safeSheetName } from '../src/xlsx.js';
import { startTestServer, devLogin } from './helpers.js';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

test('xlsx：列名、工作表名与 XML 转义', () => {
  assert.equal(columnName(1), 'A');
  assert.equal(columnName(26), 'Z');
  assert.equal(columnName(27), 'AA');
  assert.equal(columnName(52), 'AZ');
  assert.equal(columnName(53), 'BA');
  assert.equal(safeSheetName('反馈/明细:2026'), '反馈 明细 2026');
  assert.equal(safeSheetName('', 'Sheet1'), 'Sheet1');
  assert.equal(safeSheetName('x'.repeat(40)).length, 31);
  assert.equal(escapeXml('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;');
  assert.equal(escapeXml('\u0001ok'), 'ok');
});

test('xlsx：生成的包有工作簿、样式与两张表，内容按行落格', () => {
  const buffer = buildXlsx({
    sheets: [
      { name: '反馈明细', rows: [['标题', '条数'], ['定位不准 & 卡顿', 3]], widths: [20, 8] },
      { name: '统计', rows: [['项目', '值'], ['条数', 1]] }
    ]
  });
  assert.equal(buffer.subarray(0, 2).toString('utf8'), 'PK', '是一个 zip');
  const workbook = readZipEntry(buffer, 'xl/workbook.xml').toString('utf8');
  assert.ok(workbook.includes('name="反馈明细"'), '第一张表名带上');
  assert.ok(workbook.includes('name="统计"'), '第二张表名带上');
  const sheet1 = readZipEntry(buffer, 'xl/worksheets/sheet1.xml').toString('utf8');
  assert.ok(sheet1.includes('<t xml:space="preserve">标题</t>'), '表头文字');
  assert.ok(sheet1.includes('<t xml:space="preserve">定位不准 &amp; 卡顿</t>'), '内容做了 XML 转义');
  assert.ok(sheet1.includes('<v>3</v>'), '数字写成数值而不是字符串');
  assert.ok(sheet1.includes('state="frozen"'), '表头冻结');
  assert.ok(sheet1.includes('<col min="1" max="1" width="20" customWidth="1"/>'), '列宽生效');
  const types = readZipEntry(buffer, '[Content_Types].xml').toString('utf8');
  assert.ok(types.includes('/xl/worksheets/sheet2.xml'), '第二张表也在清单里');
  const styles = readZipEntry(buffer, 'xl/styles.xml').toString('utf8');
  assert.ok(styles.includes('<b/>'), '表头加粗样式');
});

test('xlsx：空表也能生成，不写坏文件', () => {
  const buffer = buildXlsx({ sheets: [{ name: '反馈明细', rows: [['唯一表头']] }] });
  const sheet = readZipEntry(buffer, 'xl/worksheets/sheet1.xml').toString('utf8');
  assert.ok(sheet.includes('唯一表头'));
  assert.ok(!sheet.includes('<row r="2">'), '只有表头时没有多余空行');
});

test('后台：一键导出按筛选条件返回 xlsx，并且要管理员令牌', async (t) => {
  const adminToken = 'export-admin-token';
  const env = await startTestServer({ adminToken });
  t.after(() => env.close());
  const auth = await devLogin(env.api, '导出测试');

  await env.api.ok('POST', '/feedback', {
    token: auth.token,
    body: {
      type: 'issue',
      category: 'location',
      content: '定位一直停在景明公寓，导出这条要能看见。',
      contact: 'exporter@example.com',
      appVersion: '2.2.0',
      versionCode: 2002000,
      platform: 'HarmonyOS',
      deviceModel: 'Test Phone',
      osVersion: 'HarmonyOS 6'
    }
  });
  await env.api.ok('POST', '/feedback', {
    token: auth.token,
    body: { type: 'suggestion', category: 'map', content: '地图上的字可以再大一点。' }
  });

  const unauthorized = await fetch(env.api.base + '/admin/feedback/export.xlsx');
  assert.equal(unauthorized.status, 401, '没有令牌不能导');

  const response = await fetch(env.api.base + '/admin/feedback/export.xlsx?status=new&type=issue', {
    headers: { 'x-admin-token': adminToken }
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), XLSX_MIME);
  const disposition = response.headers.get('content-disposition') ?? '';
  assert.ok(disposition.includes('attachment;'), '是下载而不是内嵌');
  assert.ok(disposition.includes('filename*=UTF-8'), '中文文件名走 RFC 5987');
  assert.ok(disposition.includes('.xlsx'), '扩展名是 xlsx');

  const buffer = Buffer.from(await response.arrayBuffer());
  assert.equal(buffer.subarray(0, 2).toString('utf8'), 'PK');
  const sheet = readZipEntry(buffer, 'xl/worksheets/sheet1.xml').toString('utf8');
  assert.ok(sheet.includes('提交时间'), '表头在');
  assert.ok(sheet.includes('定位一直停在景明公寓'), '命中的那条导了出来');
  assert.ok(!sheet.includes('地图上的字可以再大一点'), '按 type 过滤后不出现别的内容');
  const summary = readZipEntry(buffer, 'xl/worksheets/sheet2.xml').toString('utf8');
  assert.ok(summary.includes('导出时间'), '统计页有导出时间');
  assert.ok(summary.includes('状态 · 新反馈'), '统计页按状态计数');
});

test('后台：没有反馈时导出也是一份可打开的空表', async (t) => {
  const adminToken = 'empty-export-token';
  const env = await startTestServer({ adminToken });
  t.after(() => env.close());
  const response = await fetch(env.api.base + '/admin/feedback/export.xlsx', {
    headers: { 'x-admin-token': adminToken }
  });
  assert.equal(response.status, 200);
  const buffer = Buffer.from(await response.arrayBuffer());
  const sheet = readZipEntry(buffer, 'xl/worksheets/sheet1.xml').toString('utf8');
  assert.ok(sheet.includes('反馈ID'), '只有表头');
  assert.ok(!sheet.includes('state="frozen"') || sheet.includes('<row r="1">'), '表结构完整');
});

test('后台页面：工具栏有一键导出按钮，走带令牌的 fetch 而不是把令牌拼进 URL', async () => {
  const adminToken = 'ui-export-token';
  const env = await startTestServer({ adminToken });
  try {
    const response = await fetch(env.api.base + '/admin/ui');
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(html.includes('id="exportBtn"'), '工具栏有导出按钮');
    assert.ok(html.includes('/admin/feedback/export.xlsx?q='), '调用导出接口');
    assert.ok(!html.includes('export.xlsx?token='), '不把令牌放进查询串');
    assert.ok(html.includes("headers: { 'x-admin-token': token }"), '令牌走请求头');
  } finally {
    await env.close();
  }
});

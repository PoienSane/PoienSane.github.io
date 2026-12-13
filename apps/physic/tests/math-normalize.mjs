import assert from 'node:assert/strict';
import { normalizeHtml, normalizeText, mathIssues, katexOk } from '../pipeline/math-normalize.mjs';

const norm = (html) => normalizeHtml(html).html;
const eq = (before, after, note = '') => {
  const out = norm(before);
  assert.equal(out, after, `${note}\n输入: ${before}\n实际: ${out}\n期望: ${after}`);
};

// 1. 10 的幂被压平
eq(String.raw`<p>$8.7\times 103$</p>`, String.raw`<p>$8.7\times 10^{3}$</p>`, '密度 8.7×10³');
eq(String.raw`<p>$1.6\times 1019\,\mathrm{C}$</p>`, String.raw`<p>$1.6\times 10^{19}\,\mathrm{C}$</p>`, '两位指数');
eq(String.raw`<p>$0.6*103$</p>`, String.raw`<p>$0.6\times 10^{3}$</p>`, '乘号写成 *');
eq(String.raw`$2\times 1000$`, String.raw`$2\times 1000$`, '×1000 是真实数值，不能改');

// 2. 负指数与减法区分
eq(String.raw`$10-3\,\mathrm{m}$`, String.raw`$10^{-3}\,\mathrm{m}$`, '10⁻³ m');
eq(String.raw`$7.5\times 10-3\,\mathrm{m/s}$`, String.raw`$7.5\times 10^{-3}\,\mathrm{m/s}$`, '紧跟单位时判定为指数');
eq(String.raw`$10-3=7$`, String.raw`$10-3=7$`, '减法不改');
eq(String.raw`$10$﹣$3\,\mathrm{m}^{3}$`, String.raw`$10^{-3}\,\mathrm{m}^{3}$`, '指数被拆进两段公式');

// 3. 单位上标
eq(String.raw`$200\,\mathrm{cm}2$`, String.raw`$200\,\mathrm{cm}^{2}$`, 'cm² 被压平');
eq(String.raw`$1.29\,\mathrm{kg/m}3$`, String.raw`$1.29\,\mathrm{kg/m}^{3}$`, 'kg/m³ 被压平');
eq(String.raw`$kg/m3$`, String.raw`$\mathrm{kg/m^{3}}$`, '裸单位');
eq(String.raw`$10\,\mathrm{m/s}2$`, String.raw`$10\,\mathrm{m/s}^{2}$`, '加速度');
eq(String.raw`$c\,m$`, String.raw`$c\,m$`, 'c·m 是变量积，不能当单位');
eq('5cm2', String.raw`$5\,\mathrm{cm}^{2}$`, '正文里漏掉的 cm²');
eq('1.0×103kg/m3', String.raw`$1.0\times 10^{3}\,\mathrm{kg/m}^{3}$`, '整条密度');

// 4. 下标
eq(String.raw`$R_{}$`, '$R$', '空下标只去掉花括号');
eq(String.raw`$^{}$`, '', '空公式整段删除');
eq(String.raw`$\eta 2=G2\,\mathrm{h}2/F2\,\mathrm{s}2$`, String.raw`$\eta_{2}=G_{2}\,h_{2}/F_{2}\,\mathrm{s}2$`, 'η₂、G₂、h₂、F₂');
eq('电阻为R2', '电阻为$R_{2}$', '量名 + 变量下标');
eq('质量为m2', '质量为$m_{2}$', '质量 m₂ 不是面积');
eq('体积为5m3', String.raw`体积为$5\,\mathrm{m}^{3}$`, '体积单位不能被当成 m₃');

// 5. 变量与希腊字母
eq('高度h为0.2m', '高度$h$为0.2m', '量名 + 变量');
eq('密度ρ水', String.raw`密度$\rho_{\text{水}}$`, 'ρ水');
eq('温度为20℃', String.raw`温度为$20^\circ\mathrm{C}$`, '摄氏度');
eq('R1=5Ω', String.raw`$R_{1}=5\,\Omega$`, '变量=数值+单位');
eq('小球A带正电', '小球$A$带正电', '孤立大写符号');
eq('故选A', '故选$A$', '选项字母在解析里也是符号');

// 5b. OCR 与大小写
eq(String.raw`$3\times l_{0}^{6}\,\mathrm{t}$`, String.raw`$3\times 10^{6}\,\mathrm{t}$`, 'l₀ 是 10 的 OCR');
eq(String.raw`$5\,\mathrm{Kg}$`, String.raw`$5\,\mathrm{kg}$`, '单位大小写');
eq('5Kg的物体', String.raw`$5\,\mathrm{kg}$的物体`, '正文里的单位大小写');
eq('有A、B、C三个小球', '有$A$、$B$、$C$三个小球', '并列的标签都要包');
eq('如右图所示在纯水中的a、b两点和盐水中的c点，纯水在b点向下', '如右图所示在纯水中的$a,b$两点和盐水中的$c$点，纯水在$b$点向下', '点位小写字母作为数学符号排版');
eq('图中a，b，c三点压强', '图中$a,b,c$三点压强', '多点列表收进同一数学模式');
eq('电路a、b两点间的电阻', '电路$a,b$两点间的电阻', '端点列表');
eq('把开关拨至a点', '把开关拨至$a$点', '单独的小写点位符号');

eq('密度为1.29 Kg/m3', String.raw`密度为1.29 $\mathrm{kg/m}^{3}$`, '无数字的复合单位');

// 5b2. 指数没包公式 / 公式里的压平复合单位
eq(String.raw`$2.34\times 10$﹣3`, String.raw`$2.34\times 10^{-3}$`, '半截公式的负指数');
eq(String.raw`$kg/cm3$`, String.raw`$\mathrm{kg/cm}^{3}$`, '公式内复合单位上标');

// 5c. 公式后被拆出的复合单位
eq(String.raw`$40\,\mathrm{km}$/h`, String.raw`$40\,\mathrm{km}/h$`, '单位并回公式');
eq(String.raw`$g=10\,\mathrm{N}$/kg`, String.raw`$g=10\,\mathrm{N}/kg$`, '重力常数单位');
eq(String.raw`$5$ /2`, String.raw`$5$ /2`, '数字除法保持原样');

// 6. 不能改动的东西
eq('A．甲 B．乙', 'A．甲 B．乙', '选项标签');
eq('U盘和T恤', 'U盘和T恤', '词语里的字母');
eq('LED灯', 'LED灯', '英文缩写');
eq('<img src="/api/img/a.png" alt="题图" width="120">', '<img src="/api/img/a.png" alt="题图" width="120">', '标签与属性');
eq('<p title="高度h">高度h</p>', '<p title="高度h">高度$h$</p>', '只改文本节点');
eq('<p>10$</p>', '<p>10$</p>', '未闭合的 $ 保持原样交给 auditMath');

// 7. 幂等与 KaTeX
const sample = String.raw`<p>密度ρ水=1.0×103kg/m3，体积5cm2，R1=5Ω，高度h，$\mathrm{kg/m}3$，10-3 m</p>`;
const once = norm(sample);
assert.equal(norm(once), once, '重复归一化结果应一致');
for (const m of `${once} ${String.raw`$8.7\times 103$`} ${String.raw`$1.29\,\mathrm{kg/m}3$`}`.match(/\$[^$]*\$/g)) {
  assert(katexOk(m.slice(1, -1)), `KaTeX 解析失败: ${m}`);
}

// 8. 复核标记
assert.equal(mathIssues(String.raw`$8.7\times 103$`).length, 1);
assert.equal(mathIssues(String.raw`$2\times 100\%$`).length, 0);
assert.equal(mathIssues(String.raw`$1.0\times 10^{3}$`).length, 0);

// 9. 文本级入口
assert.equal(normalizeText('5cm2'), String.raw`$5\,\mathrm{cm}^{2}$`);

console.log('math-normalize: ok');

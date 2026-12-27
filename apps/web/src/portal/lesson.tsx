import { useState } from 'react';
import { Check, Printer } from 'lucide-react';
import { DownloadAction } from './transfers';
import { saveFile } from './downloads';
import './lesson.css';

const groups = ['一本书', '两本书'];

function median(values: string[]) {
  if (values.some((v) => !v.trim() || !Number.isFinite(Number(v)) || Number(v) < 0)) return;
  return values.map(Number).sort((a, b) => a - b)[1];
}

export function RampLab() {
  const [high, setHigh] = useState(false);
  const [entries, setEntries] = useState(['', '', '', '', '', '']);
  const distances = [entries.slice(0, 3), entries.slice(3)];
  const [lowResult, highResult] = distances.map(median);
  const height = high ? 96 : 48;
  const base = 325 - Math.sqrt(260 ** 2 - height ** 2);
  const result =
    lowResult === undefined || highResult === undefined
      ? '每组填满三次，就能比较中间值。'
      : highResult === lowResult
        ? '两组中间值相同。'
        : groups[Number(highResult > lowResult)] +
          '这组的中间值多了 ' +
          Number(Math.abs(highResult - lowResult).toPrecision(12)) +
          ' 厘米。';
  return (
    <section className="ramp-lab" aria-label="纸球实验">
      <div className="ramp-stage">
        <div>
          <h3>坡道越高，纸球滚得越远吗？</h3>
          <p>固定坡底，换一摞同样厚的书。每次把同一颗纸球放在起点，松手让它自己滚。</p>
          <fieldset aria-label="坡道高度">
            {groups.map((name, i) => (
              <label key={name}>
                <input type="radio" name="slope" checked={high === !!i} onChange={() => setHigh(!!i)} />
                <span>
                  {name}
                  <Check size={18} aria-hidden />
                </span>
              </label>
            ))}
          </fieldset>
        </div>
        <svg
          viewBox="0 0 500 232"
          role="img"
          aria-label={groups[Number(high)] + '垫起纸板，纸球从左侧高处向右滚到坡底线。'}
        >
          <path d="M15 185H485 M325 174V204" stroke="var(--paper)" strokeWidth="2" />
          {[0, 1].slice(0, high ? 2 : 1).map((n) => (
            <g key={n} transform={`translate(${base - 47} ${139 - n * 48})`}>
              <rect width="46" height="44" fill="var(--panel-accent)" />
              <path d="M4 9H46V35H4Z" fill="var(--paper)" />
            </g>
          ))}
          <g transform={`translate(325 183) rotate(${(Math.asin(height / 260) * 180) / Math.PI})`}>
            <path d="M-260 0H0" stroke="var(--paper)" strokeWidth="6" />
            <circle cx="-237" cy="-24" r="21" fill="var(--panel-accent)" />
            <path
              d="M-248 -32L-230 -20L-239 -8M-230 -20L-218 -28"
              stroke="var(--ink)"
              fill="none"
              strokeWidth="3"
            />
            <path
              d="M-170 -22H-90L-103 -35M-90 -22L-103 -9"
              stroke="var(--paper)"
              strokeWidth="4"
              fill="none"
            />
          </g>
          <text x="325" y="226" textAnchor="middle" fontSize="23" fill="var(--paper)">
            坡底线
          </text>
        </svg>
      </div>
      <h3>从坡底线量到球心下方</h3>
      <p>等球停稳再量，单位用厘米。可以口述距离，请同伴记录。</p>
      {distances.map((values, group) => (
        <fieldset className="ramp-row" key={group}>
          <legend>{groups[group]}</legend>
          {values.map((value, i) => (
            <label key={i}>
              第 {i + 1} 次
              <input
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                value={value}
                aria-label={groups[group] + '第' + (i + 1) + '次距离，厘米'}
                onChange={(event) => {
                  const next = [...entries];
                  next[group * 3 + i] = event.target.value;
                  setEntries(next);
                }}
              />
            </label>
          ))}
          <div>
            中间值<strong>{median(values) ?? '—'}</strong>
          </div>
        </fieldset>
      ))}
      <p role="status">{entries.some((v) => Number(v) < 0) ? '距离请填零或正数。' : result}</p>
      <div className="row lib-actions">
        <DownloadAction
          className="btn ink"
          filename="ramp-record.csv"
          caption="保存实验记录"
          generate={() =>
            saveFile(
              'ramp-record.csv',
              [
                '坡道,第一次(cm),第二次(cm),第三次(cm),中间值(cm)',
                ...distances.map((values, i) => [groups[i], ...values, median(values)].join(',')),
              ].join('\n'),
            )
          }
        />
        <a className="btn outline" href="/8347-ramp.pdf" target="_blank" rel="noreferrer">
          <Printer size={20} />
          打开打印版
        </a>
      </div>
    </section>
  );
}

const assets: Record<string, [string, string][]> = {
  'open-belt-fs': [
    ['belt.fs', '下载 FeatureScript'],
    ['onshape.pdf', '安装与尺寸核对 PDF'],
  ],
  'paper-ramp-lab': [
    ['ramp-kit.zip', '下载完整教学包'],
    ['ramp.pdf', '教案与大字任务卡 PDF'],
  ],
  'marker-pair': [
    ['markers.scad', '可编辑 CAD'],
    ['marker-1.stl', '一凸纹 STL'],
    ['marker-2.stl', '两凸纹 STL'],
    ['markers.pdf', '尺寸图与使用说明 PDF'],
  ],
};

export function lessonFiles(id: string) {
  return Object.hasOwn(assets, id) ? assets[id] : undefined;
}

export function Lesson({ id }: { id: string }) {
  const files = lessonFiles(id);
  if (!files) return null;
  return (
    <>
      <div className="row lib-actions">
        {files.map(([file, caption], index) => (
          <DownloadAction
            key={file}
            filename={'8347-' + file}
            href={'/8347-' + file}
            caption={caption}
            className={index ? 'btn outline' : 'btn ink'}
          />
        ))}
      </div>
      {id === 'paper-ramp-lab' && <RampLab />}
    </>
  );
}

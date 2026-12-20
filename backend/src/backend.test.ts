import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildApiSignature } from './codeforcesClient.js';
import { parseStandingsHtml } from './htmlStandingsParser.js';

describe('buildApiSignature', () => {
  it('generates valid Codeforces SHA-512 apiSig', () => {
    const { apiSig, rand } = buildApiSignature(
      'contest.list',
      { apiKey: 'mykey', time: 1700000000, gym: true },
      'mysecret',
      '123456'
    );
    expect(rand).toBe('123456');
    const expectedHash = crypto
      .createHash('sha512')
      .update('123456/contest.list?apiKey=mykey&gym=true&time=1700000000#mysecret')
      .digest('hex');
    expect(apiSig).toBe(`123456${expectedHash}`);
  });
});

describe('parseStandingsHtml', () => {
  it('parses a minimal Codeforces standings table', () => {
    const html = `
      <html>
        <head><title>Leage of ITIians - Codeforces</title></head>
        <body>
          <table class="standings">
            <tr>
              <th>#</th><th>Who</th><th>=</th><th>Penalty</th>
              <th><a title="Alpha">A</a></th>
              <th><a title="Beta">B</a></th>
            </tr>
            <tr>
              <td>1</td>
              <td><a class="rated-user">team_one</a></td>
              <td>2</td>
              <td>115</td>
              <td><span class="cell-accepted">+</span><span class="cell-time">00:35</span></td>
              <td><span class="cell-accepted">+1</span><span class="cell-time">01:00</span></td>
            </tr>
          </table>
        </body>
      </html>
    `;
    const ds = parseStandingsHtml(html, { contestId: 658614, groupCode: 'v7LyiucCMh' });
    expect(ds.metadata.id).toBe(658614);
    expect(ds.problems).toHaveLength(2);
    expect(ds.participants).toHaveLength(1);
    expect(ds.participants[0].name).toBe('team_one');
    // 1 AC on A, 1 WA + 1 AC on B
    expect(ds.submissions).toHaveLength(3);
  });

  it('parses group contest standings with custom problem labels and problemId attributes', () => {
    const html = `
      <html>
        <head><title>Leage of ITIians - Codeforces</title></head>
        <body>
          <table class="standings">
            <tr>
              <th>#</th><th>Who</th><th>=</th><th>Penalty</th>
              <th><a href="/group/v7LyiucCMh/contest/658614/problem/A" title="A_Blue">A_Blue</a></th>
              <th><a href="/group/v7LyiucCMh/contest/658614/problem/B" title="B_Silver">B_Silver</a></th>
              <th><a href="/group/v7LyiucCMh/contest/658614/problem/C" title="C_Green">C_Green</a></th>
            </tr>
            <tr participantId="1001">
              <td>1</td>
              <td class="contestant-cell"><a class="rated-user" href="/profile/alice">alice</a></td>
              <td>2</td>
              <td>95</td>
              <td problemId="501"><span class="cell-accepted">+</span><span class="cell-time">00:15</span></td>
              <td problemId="502"><span class="cell-accepted">+1</span><span class="cell-time">01:00</span></td>
              <td problemId="503"><span class="cell-rejected">-2</span></td>
            </tr>
          </table>
        </body>
      </html>
    `;
    const ds = parseStandingsHtml(html, { contestId: 658614, groupCode: 'v7LyiucCMh' });
    expect(ds.problems.map((p) => p.index)).toEqual(['A', 'B', 'C']);
    expect(ds.problems.map((p) => p.name)).toEqual(['A_Blue', 'B_Silver', 'C_Green']);
    expect(ds.participants[0].id).toBe('cf:1001');
    expect(ds.participants[0].name).toBe('alice');
    // A: 1 AC, B: 1 WA + 1 AC, C: 2 WA
    expect(ds.submissions).toHaveLength(5);
  });

  it('throws clear errors when table or problem links are missing', () => {
    expect(() => parseStandingsHtml('<div>No table here</div>')).toThrow(/table\.standings/i);
    expect(() =>
      parseStandingsHtml('<table class="standings"><tr><th>#</th><th>Who</th></tr></table>')
    ).toThrow(/problem columns/i);
  });

  it('throws a validation error when td[problemId] count does not match problem headers', () => {
    const html = `
      <table class="standings">
        <tr>
          <th>#</th><th>Who</th><th>=</th><th>Penalty</th>
          <th><a href="/group/g1/contest/1/problem/A" title="A_Blue">A_Blue</a></th>
          <th><a href="/group/g1/contest/1/problem/B" title="B_Silver">B_Silver</a></th>
        </tr>
        <tr participantId="10">
          <td>1</td><td class="contestant-cell"><a>bob</a></td><td>1</td><td>20</td>
          <td problemId="99"><span class="cell-accepted">+</span><span class="cell-time">00:20</span></td>
        </tr>
      </table>
    `;
    expect(() => parseStandingsHtml(html)).toThrow(/cell count mismatch/i);
  });

  it('distinguishes unofficial participants from official contestants in HTML standings', () => {
    const html = `
      <table class="standings">
        <tr>
          <th>#</th><th>Who</th><th>=</th><th>Penalty</th>
          <th><a href="/group/g1/contest/1/problem/A" title="A_Blue">A_Blue</a></th>
        </tr>
        <tr participantId="1" class="out-of-competition">
          <td>*</td>
          <td class="contestant-cell"><a class="rated-user">ghost</a><sup>*</sup></td>
          <td>1</td><td>0</td>
          <td problemId="10"><span class="cell-accepted">+</span><span class="cell-time">00:00</span></td>
        </tr>
        <tr participantId="2">
          <td>1</td>
          <td class="contestant-cell"><a class="rated-user">official</a></td>
          <td>1</td><td>15</td>
          <td problemId="10"><span class="cell-accepted">+</span><span class="cell-time">00:15</span></td>
        </tr>
      </table>
    `;
    const ds = parseStandingsHtml(html);
    expect(ds.participants[0].participantType).toBe('OUT_OF_COMPETITION');
    expect(ds.participants[1].participantType).toBe('CONTESTANT');
  });
});

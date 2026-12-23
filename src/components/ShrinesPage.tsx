import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { SHRINES } from '../lib/shrines';
import { pageTitle, setPageMeta } from '../lib/pageMeta';

export default function ShrinesPage() {
  useEffect(() => {
    setPageMeta(
      pageTitle('Shrines'),
      'Shrines in The Hell 4: each shrine’s effect and the message it shows.',
    );
  }, []);

  return (
    <main className="wrap">
      <div className="detail">
        <div className="crumbs">
          <Link to="/">Home</Link> › Shrines
        </div>
        <div className="detail-head">
          <h2>Shrines</h2>
          <span className="chip cat-OTHER">{SHRINES.length} shrines</span>
        </div>
        <div className="table-wrap">
          <table className="shrines">
            <thead>
              <tr>
                <th>Shrine</th>
                <th>Effect</th>
                <th>Text</th>
              </tr>
            </thead>
            <tbody>
              {SHRINES.map(s => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>
                    {s.effect.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </td>
                  <td className="shrine-text">
                    {s.text.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}

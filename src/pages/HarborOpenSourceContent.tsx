import { harborOpenSourceCopy } from '../content/apps/harbor.open-source';

export default function HarborOpenSourceContent({ language }: { language: string }) {
  const copy = harborOpenSourceCopy(language);
  return <section className="product-section product-feature-section harbor-licences">
    <div className="product-section-heading">
      <h2>VLCKit / libVLC</h2>
      <p>Copyright © the VideoLAN VLC media player developers.</p>
    </div>
    <div>
      <p>{copy.licence}</p>
      <p>{copy.rights}</p>
      <a className="harbor-inline-link" href="/apps/harbor/open-source/LGPL-2.1.txt">{copy.fullText}</a>
      <h3>{copy.projects}</h3>
      <ul className="harbor-licence-links">
        <li><a href="https://code.videolan.org/videolan/VLCKit" target="_blank" rel="noreferrer">VLCKit</a></li>
        <li><a href="https://code.videolan.org/videolan/vlc" target="_blank" rel="noreferrer">VLC / libVLC</a></li>
      </ul>
    </div>
  </section>;
}

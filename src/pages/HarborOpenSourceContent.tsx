import { useState } from 'react';
import DocumentLayout from '../components/DocumentLayout';
import { harborDelivery, harborOpenSourceCopy, type DeliveryArtifact } from '../content/apps/harbor.open-source';

const versions = [...new Set(harborDelivery.applicationBuilds.map((app) => app.version))];
const builds = harborDelivery.applicationBuilds.map((app) => {
  const files = harborDelivery.relink.verified
    ? harborDelivery.relink.artifacts.filter((file) => file.href && file.version === app.version && file.build === app.build)
    : [];
  const version = `${app.version} (${app.build})`;
  const platforms = files.map((file) => file.platform === 'macos' ? 'macOS' : 'iOS').join(' / ');
  return { app, files, version, label: platforms ? `${version} · ${platforms}` : version };
});

export default function HarborOpenSourceContent({ language }: { language: string }) {
  const copy = harborOpenSourceCopy(language);
  const [selectedVersion, setSelectedVersion] = useState(builds[0]?.version);
  const selected = builds.find((build) => build.version === selectedVersion);
  const artifact = (file: DeliveryArtifact, label: string, description: string, version?: string) => file.href ? <li key={file.filename} className="harbor-download">
    <a className="harbor-download-link" href={file.href} aria-label={version ? `${label} · Harbor ${version}` : undefined}>{label}<span aria-hidden="true">↗</span></a>
    <details>
      <summary>{copy.fileDetails}</summary>
      <p>{description}</p>
      <dl className="harbor-download-meta">
        <div><dt>{copy.file}</dt><dd><code>{file.filename}</code></dd></div>
        <div><dt>{copy.size}</dt><dd>{file.bytes.toLocaleString(language)} {copy.bytes}</dd></div>
        <div><dt>{copy.hash}</dt><dd><code>{file.sha256}</code></dd></div>
      </dl>
    </details>
  </li> : null;

  const buildDownloads = ({ app, files, version }: typeof builds[number]) => {
    const materials = app.libraryMaterials;
    return <div className="harbor-relink-build" key={version}>
      <p className="harbor-delivery-note">{app.offerIncluded ? copy.offerIncluded : copy.historicalBuild}</p>
      {materials && <ul className="harbor-downloads">
        {artifact(materials.source, copy.source, copy.sourceDetail, version)}
        {artifact(materials.manifest, copy.sourceManifest, copy.sourceManifestDetail, version)}
        {materials.notices && artifact(materials.notices, copy.notices, copy.noticesDetail, version)}
      </ul>}
      {files.length ? <ul className="harbor-downloads">{files.map((file) => artifact(file, file.platform === 'macos' ? copy.relinkMac : copy.relinkIOS, copy.relinkDetail, version))}</ul>
        : <p className="harbor-delivery-note">{copy.noPublishedRelink}</p>}
    </div>;
  };

  return <>
    <section className="product-section harbor-delivery" id="downloads">
      <div className="product-section-heading"><h2>{copy.downloads}</h2></div>
      <dl className="harbor-delivery-version">
        <div><dt>{copy.variant}</dt><dd>VLCKit {harborDelivery.vlckitVersion} / libVLC {harborDelivery.libvlcVersion}<br /><code>{harborDelivery.libraryVariant}</code></dd></div>
        <div><dt>{copy.application}</dt><dd>{versions.join(' · ')}<br /><a href="#relink">{copy.findBuild} ↓</a></dd></div>
      </dl>
      <p className="harbor-delivery-note">{copy.versionNote}</p>
      <ul className="harbor-downloads">
        {artifact(harborDelivery.source, copy.source, copy.sourceDetail)}
        {artifact(harborDelivery.notices, copy.notices, copy.noticesDetail)}
        {artifact(harborDelivery.offer, copy.offer, copy.offerDetail)}
        {artifact(harborDelivery.objectLicense, copy.objectLicense, copy.objectLicenseDetail)}
      </ul>
      {!harborDelivery.source.href && <p className="harbor-delivery-note">{copy.pending}</p>}
      <p className="harbor-delivery-note">{copy.integrity}</p>
      {harborDelivery.checksums.href && <a className="harbor-inline-link" href={harborDelivery.checksums.href}>{copy.checksums}<span aria-hidden="true">↗</span></a>}
    </section>

    <section className="product-section harbor-delivery" id="relink">
      <div className="product-section-heading"><h2>{copy.relink}</h2></div>
      <p className="harbor-delivery-note">{copy.relinkGuide}</p>
      {selected ? <>
        {import.meta.env.SSR ? <p>{selected.label}</p> : <label className="harbor-build-picker">{copy.chooseBuild}
          <select value={selectedVersion} onChange={(event) => setSelectedVersion(event.target.value)}>
            {builds.map(({ version, label }) => <option key={version} value={version}>{label}</option>)}
          </select>
        </label>}
        {buildDownloads(selected)}
        {/* The static page must also work if the client bundle fails to load. */}
        {import.meta.env.SSR && builds.length > 1 && <details>
          <summary>{copy.findBuild}</summary>
          {builds.slice(1).map((build) => <details key={build.version}>
            <summary>{build.label}</summary>
            {buildDownloads(build)}
          </details>)}
        </details>}
      </> : <p className="harbor-delivery-note">{copy.pendingRelink}</p>}
    </section>

    <DocumentLayout title={copy.instructions} eyebrow="Harbor" contentLanguage={language}
      meta={harborDelivery.libraryVariant} intro={copy.intro} sections={copy.sections}>
      <h3>{copy.references}</h3>
      <ul className="harbor-licence-links">
        <li><a href="/apps/harbor/open-source/LGPL-2.1.txt">{copy.lgpl}</a></li>
        <li><a href="https://code.videolan.org/videolan/VLCKit" target="_blank" rel="noreferrer">{copy.vlckitProject}</a></li>
        <li><a href={`https://code.videolan.org/videolan/VLCKit/-/tree/${harborDelivery.vlckitCommit}`} target="_blank" rel="noreferrer">{copy.vlckit} · <code>{harborDelivery.vlckitCommit.slice(0, 8)}</code></a></li>
        <li><a href={`https://code.videolan.org/videolan/vlc/-/tree/${harborDelivery.libvlcCommit}`} target="_blank" rel="noreferrer">{copy.libvlc} · <code>{harborDelivery.libvlcCommit.slice(0, 8)}</code></a></li>
        <li><a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/" target="_blank" rel="noreferrer">{copy.apple}</a></li>
      </ul>
    </DocumentLayout>
  </>;
}

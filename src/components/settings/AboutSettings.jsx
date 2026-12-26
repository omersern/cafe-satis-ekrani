import { Box, Row } from './parts';

export default function AboutSettings() {
  return (
    <>
      <Box title="Uygulama">
        <Row label="Uygulama"><span>Webbek WPOS Cafe</span></Row>
        <Row label="Çalışma ortamı"><span>Web</span></Row>
        <Row label="Lisans"><span className="st" data-g="">Aktif</span></Row>
      </Box>
      <p className="soft">© {new Date().getFullYear()} Webbek WPOS. Tüm hakları saklıdır.</p>
    </>
  );
}

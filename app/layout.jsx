import "./globals.css";

export const metadata = {
  title: "케어로드 CareRoad - 만성질환자 안심여행",
  description: "질환·알러지를 등록하면 안심 식당부터 산책·드라이브·하루 일정까지 내 몸에 맞춰 설계해 주는 여행 동반 서비스",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
      </head>
      <body>{children}</body>
    </html>
  );
}

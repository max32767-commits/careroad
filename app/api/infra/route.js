/* 안심 인프라 프록시: 심평원(병원·약국) + E-Gen(응급의료기관)
   - 좌표 반경 기반 조회, 전부 성공한 응답만 30분 캐시 (Cache-Control)
   - 심평원 병원·약국 조회가 늦거나 실패하면 카카오 로컬(무료 쿼터)로 대체 (KAKAO_REST_KEY 없으면 건너뜀)
   - 일부 API는 XML만 지원 -> JSON 시도 후 XML 폴백 파싱
   - 실패 시 { ok:false } -> 클라이언트는 안내 문구 표시 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { svcKey } from "@/lib/apiKey";
import { unstable_cache } from "next/cache";

/* 간단 XML <item> 파서 (외부 라이브러리 없이) */
function xmlItems(xml) {
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(xml))) {
    const obj = {};
    const fieldRe = /<([A-Za-z0-9_]+)>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/\1>/g;
    let f;
    while ((f = fieldRe.exec(m[1]))) obj[f[1]] = f[2].trim();
    items.push(obj);
  }
  return items;
}

/* JSON 우선, 실패 시 XML 폴백으로 item 배열 추출
   - 상위 API가 느리거나 멈추면 전체 응답이 같이 멈추므로 4초 타임아웃 (재시도 포함 최대 8초)
   - data.go.kr은 장애 시에도 HTTP 200 + resultCode 오류를 주므로 오류로 판정해 throw
     (예: 심평원 resultCode 99 "ResourceLimitException" - 상위 서버 과부하)
   - 오류 응답이 30분 캐시에 박히지 않도록 상위 호출은 no-store, 캐시는 최종 응답 헤더로 제어 */
async function fetchItemsOnce(url) {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(4000) });
  const text = await res.text();
  if (!res.ok) throw new Error("http-" + res.status);
  try {
    const json = JSON.parse(text);
    const code = json?.response?.header?.resultCode;
    if (code != null && Number(code) !== 0) throw new Error("upstream-" + code);
    let items = json?.response?.body?.items?.item || [];
    if (!Array.isArray(items)) items = [items];
    return items.filter(Boolean);
  } catch (e) {
    if (String(e.message).startsWith("upstream-")) throw e;
    const code = (text.match(/<resultCode>\s*([^<]*)<\/resultCode>/) || [])[1];
    if (code != null && Number(code) !== 0) throw new Error("upstream-" + code);
    if (/<(errMsg|returnAuthMsg)>/.test(text)) throw new Error("upstream-error");
    return xmlItems(text);
  }
}

/* 일시 장애 대비 1회 재시도 */
async function fetchItems(url) {
  try {
    return await fetchItemsOnce(url);
  } catch (_) {
    return await fetchItemsOnce(url);
  }
}

/* 성공한 조회 결과만 30분 캐시 (throw된 실패는 캐시되지 않음)
   -> 상위 서버가 잠시 느려져도 직전 성공 데이터로 응답 */
const cachedItems = unstable_cache((url) => fetchItems(url), ["infra-items"], { revalidate: 1800 });

/* 하버사인 거리 (km) */
function distKm(lat1, lon1, lat2, lon2) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const fmtDist = (km) => (km == null || Number.isNaN(km) ? null : km < 10 ? `${km.toFixed(1)}km` : `${Math.round(km)}km`);

/* 카카오 로컬 검색: 반경 안에서 가까운 순. 실패하면 빈 배열 */
async function kakaoSearch(kind, params, lat, lon, radius) {
  const kakaoKey = process.env.KAKAO_REST_KEY;
  if (!kakaoKey) return [];
  try {
    const res = await fetch(
      `https://dapi.kakao.com/v2/local/search/${kind}.json?${new URLSearchParams(params)}` +
      `&x=${lon}&y=${lat}&radius=${radius}&sort=distance&size=15`,
      { headers: { Authorization: "KakaoAK " + kakaoKey }, cache: "no-store", signal: AbortSignal.timeout(2000) }
    );
    if (!res.ok) return [];
    const docs = (await res.json())?.documents || [];
    return docs.filter((d) => d.place_name && !d.place_name.includes("동물"));
  } catch (_) {
    return [];
  }
}

const kakaoDist = (d, lat, lon) => fmtDist(d.distance ? Number(d.distance) / 1000 : distKm(lat, lon, Number(d.y), Number(d.x)));

/* 키워드로 찾은 가장 가까운 병원(HP8) 하나 */
async function kakaoHospital(query, lat, lon, radius) {
  const docs = await kakaoSearch("keyword", { query, category_group_code: "HP8" }, lat, lon, radius);
  return docs.find((d) => !/동물|치과|한의|한방/.test(d.category_name || "")) || null;
}

/* 심평원 대체: 가까운 약국(PM9) 2곳, 심평원과 같은 5km. 카카오에도 운영시간이 없어 '전화 확인' 표시 */
async function kakaoPharmacies(lat, lon) {
  const docs = await kakaoSearch("category", { category_group_code: "PM9" }, lat, lon, 5000);
  return docs.filter((d) => !/동물|한약/.test(d.category_name || "")).slice(0, 2).map((d) => ({
    name: d.place_name, dist: kakaoDist(d, lat, lon), tel: d.phone || null, open: null, night: false, source: "kakao",
  }));
}

/* 심평원 대체: '투석' 검색(20km)을 먼저 쓰고, 없으면 심평원과 같은 조건의 내과(10km)
   - 검색어로 찾은 것이라 투석 가능 여부는 여기서도 전화 확인 안내 */
async function kakaoDialysis(lat, lon) {
  const [dial, internal] = await Promise.all([
    kakaoHospital("투석", lat, lon, 20000),
    kakaoHospital("내과", lat, lon, 10000),
  ]);
  const d = dial || internal;
  if (!d) return null;
  return {
    name: d.place_name,
    dist: kakaoDist(d, lat, lon),
    tel: d.phone || null,
    open: dial ? "투석 검색 결과 · 투석 가능 여부 전화 확인" : "내과 · 인공신장실 보유 여부 전화 확인",
    source: "kakao",
  };
}

/* 심평원 병원(내과) - 인공신장실 안내용. 보유 여부는 별도 데이터가 없어 전화 확인 안내 */
async function hiraDialysis(url, lat, lon) {
  const it = (await cachedItems(url))[0];
  if (!it || !it.yadmNm) return null;
  return {
    name: it.yadmNm,
    dist: it.distance != null ? fmtDist(Number(it.distance) / 1000) : fmtDist(distKm(lat, lon, Number(it.YPos), Number(it.XPos))),
    tel: it.telno || null,
    open: "내과 · 인공신장실 보유 여부 전화 확인",
  };
}

/* 심평원 약국: 좌표 반경 5km (distance는 미터 단위로 반환됨) */
async function hiraPharmacies(url, lat, lon) {
  return (await cachedItems(url)).slice(0, 2).map((it) => ({
    name: it.yadmNm,
    dist: it.distance != null ? fmtDist(Number(it.distance) / 1000) : fmtDist(distKm(lat, lon, Number(it.YPos), Number(it.XPos))),
    tel: it.telno || null,
    open: null, /* 심평원 기본목록엔 운영시간 없음 - UI에서 '전화 확인' 표시 */
    night: false,
  })).filter((p) => p.name);
}

/* 심평원이 첫 시도(4초) 안에 답하면 그 결과, 늦거나 실패하거나 비면 카카오로 대체
   - 카카오에도 없으면 심평원 재시도 결과까지 기다림 (이전과 같은 최대 8초)
   - error: 심평원을 못 쓴 이유. 있으면 응답을 1분만 캐시해 곧 심평원을 다시 조회 */
const HIRA_WAIT_MS = 4200;
const found = (v) => (Array.isArray(v) ? v.length > 0 : v != null);
async function hiraOrKakao(hiraPromise, kakao, empty) {
  const hira = hiraPromise.then(
    (value) => ({ value, error: null }),
    (e) => ({ value: empty, error: e?.message || "error" })
  );
  let timer;
  const late = new Promise((done) => { timer = setTimeout(() => done({ value: empty, error: "slow" }), HIRA_WAIT_MS); });
  const first = await Promise.race([hira, late]);
  clearTimeout(timer);
  if (found(first.value)) return first;
  const value = await kakao();
  return found(value) ? { value, error: first.error } : hira;
}

export async function GET(request) {
  const key = svcKey(process.env.HIRA_KEY || process.env.EGEN_KEY || process.env.DATA_GO_KEY);
  if (!key) return Response.json({ ok: false, reason: "no-key" });

  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));
  if (!lat || !lon) return Response.json({ ok: false, reason: "no-coord" });

  const infra = { pharmacies: [], er: null, dialysis: null, toilets: null };

  const pharmUrl =
    `https://apis.data.go.kr/B551182/pharmacyInfoService/getParmacyBasisList` +
    `?serviceKey=${key}&pageNo=1&numOfRows=3&_type=json` +
    `&xPos=${lon}&yPos=${lat}&radius=5000`;
  const erUrl =
    `https://apis.data.go.kr/B552657/ErmctInfoInqireService/getEgytLcinfoInqire` +
    `?serviceKey=${key}&pageNo=1&numOfRows=1&WGS84_LON=${lon}&WGS84_LAT=${lat}`;
  const hospUrl =
    `https://apis.data.go.kr/B551182/hospInfoServicev2/getHospBasisList` +
    `?serviceKey=${key}&pageNo=1&numOfRows=1&_type=json` +
    `&xPos=${lon}&yPos=${lat}&radius=10000&dgsbjtCd=01`;

  /* 세 API를 동시에 호출 - 하나가 느리거나 실패해도 나머지는 그대로 응답 */
  const [pharmacy, er, hospital] = await Promise.all([
    hiraOrKakao(hiraPharmacies(pharmUrl, lat, lon), () => kakaoPharmacies(lat, lon), []),
    cachedItems(erUrl).then((value) => ({ value, error: null }), (e) => ({ value: [], error: e?.message || "error" })),
    hiraOrKakao(hiraDialysis(hospUrl, lat, lon), () => kakaoDialysis(lat, lon), null),
  ]);

  /* 1) 약국: 심평원 우선, 안 되면 카카오 */
  infra.pharmacies = pharmacy.value;

  /* 2) E-Gen 응급의료기관: 위치기반 조회 (XML) */
  const it = er.value[0];
  if (it && it.dutyName) {
    const eLat = Number(it.wgs84Lat || it.latitude), eLon = Number(it.wgs84Lon || it.longitude);
    infra.er = {
      name: it.dutyName,
      dist: it.distance != null ? fmtDist(Number(it.distance)) : fmtDist(distKm(lat, lon, eLat, eLon)),
      tel: it.dutyTel1 || null,
      open: "24시간",
    };
  }

  /* 3) 병원(내과·투석): 심평원 우선, 안 되면 카카오 */
  infra.dialysis = hospital.value;

  const ok = infra.pharmacies.length > 0 || infra.er != null;
  /* 세 API 모두 성공한 응답만 30분 캐시, 일부 실패 시 1분 뒤 재조회 (실패가 캐시에 남지 않게) */
  const failed = Object.entries({ pharmacy, er, hospital }).filter(([, r]) => r.error).map(([name, r]) => name + ":" + r.error);
  const allOk = failed.length === 0;
  return Response.json(
    ok ? { ok: true, infra, ...(failed.length ? { failed } : {}) } : { ok: false, reason: allOk ? "empty" : "fetch-failed", failed },
    { headers: { "Cache-Control": allOk ? "public, s-maxage=1800, stale-while-revalidate=600" : ok ? "public, s-maxage=60" : "no-store" } }
  );
}

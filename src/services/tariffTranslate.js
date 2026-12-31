// Tra cứu / dịch mô tả sửa chữa (DESCRIPTION OF REPAIRER) sang tiếng Việt

export function normalizeText(value) {
  return String(value == null ? '' : value)
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function dictKey(value) {
  return normalizeText(value).toUpperCase()
}

// Từ điển thuật ngữ sửa chữa container (英语 → Tiếng Việt), áp dụng theo cụm dài nhất trước
const GLOSSARY = [
  // Cụm kích thước hay gặp
  ['UP TO FIRST 15 CM (6 IN.)', '15 CM (6 IN) ĐẦU TIÊN'],
  ['FIRST 15 CM (6 IN.)', '15 CM (6 IN) ĐẦU TIÊN'],
  ['EACH ADDITIONAL 15 CM (6 IN.)', 'MỖI 15 CM (6 IN) BỔ SUNG THÊM'],
  ['FIRST 5%', '5% ĐẦU TIÊN'],
  ['NEXT 5 %', '5% TIẾP THEO'],
  ['NEXT 5%', '5% TIẾP THEO'],
  ['SUBSEQUENT 5% EACH', 'MỖI 5% TIẾP THEO'],

  // Bộ phận / cụm ghép
  ['DOOR GASKET RETAINER STRIP', 'THANH GIỮ GIOĂNG CỬA'],
  ['DOOR GASKET RETAINING STRIP', 'THANH GIỮ GIOĂNG CỬA'],
  ['DOOR HINGE ASSEMBLY', 'CỤM BẢN LỀ CỬA'],
  ['REPLACEMENT OF', 'THAY THẾ'],
  ['TOP SIDE RAIL', 'THANH DỌC TRÊN'],
  ['TOP SIDERAIL', 'THANH DỌC TRÊN'],
  ['BOTTOM SIDE RAIL', 'THANH DỌC DƯỚI'],
  ['BOTTOM SIDERAIL', 'THANH DỌC DƯỚI'],
  ['TOP SIDE RAIL FLANGE', 'CÁNH THANH DỌC TRÊN'],
  ['BOTTOM SIDE RAIL FLANGE', 'CÁNH THANH DỌC DƯỚI'],
  ['BOTTOM SIDE RAIL CORNER GUSSET', 'TẤM GIA CỐ GÓC THANH DỌC DƯỚI'],
  ['INTERIOR TOP SIDE RAIL', 'THANH DỌC TRÊN BÊN TRONG'],
  ['SIDE RAIL', 'THANH DỌC'],
  ['TOP RAIL', 'THANH TRÊN'],
  ['BOTTOM RAIL', 'THANH DƯỚI'],
  ['SIDE PANELS', 'TẤM VÁCH BÊN'],
  ['SIDE PANEL', 'TẤM VÁCH BÊN'],
  ['SIDE POST', 'TRỤ BÊN'],
  ['CORNER POST', 'TRỤ GÓC'],
  ['CORNER CASTING', 'KHỐI ĐÚC GÓC'],
  ['CORNER FITTING', 'KHỚP GÓC'],
  ['FRONT CORNER', 'GÓC TRƯỚC'],
  ['REAR CORNER', 'GÓC SAU'],
  ['DOOR GASKET', 'GIOĂNG CỬA'],
  ['GASKET RETAINER', 'THANH GIỮ GIOĂNG'],
  ['GASKET', 'GIOĂNG'],
  ['DOOR HINGE', 'BẢN LỀ CỬA'],
  ['HINGE PIN', 'CHỐT BẢN LỀ'],
  ['HINGES', 'BẢN LỀ'],
  ['HINGE', 'BẢN LỀ'],
  ['LOCKING BAR', 'THANH KHÓA'],
  ['LOCK BAR', 'THANH KHÓA'],
  ['LOCKING CAM', 'CAM KHÓA'],
  ['LOCK CAM', 'CAM KHÓA'],
  ['LOCKING HANDLE', 'TAY KHÓA'],
  ['DOOR PANEL', 'CÁNH CỬA'],
  ['DOOR FRAME', 'KHUNG CỬA'],
  ['DOOR', 'CỬA'],
  ['FLOORBOARD', 'VÁN SÀN'],
  ['FLOOR BOARD', 'VÁN SÀN'],
  ['FLOOR', 'SÀN'],
  ['INTERIOR PANEL', 'TẤM VÁCH BÊN TRONG'],
  ['EXTERIOR PANEL', 'TẤM VÁCH BÊN NGOÀI'],
  ['ROOF PANEL', 'TẤM MÁI'],
  ['ROOF', 'MÁI'],
  ['HEADER PLATE', 'TẤM ĐẦU'],
  ['HEADER', 'THANH ĐẦU'],
  ['DRIP PAN', 'MÁNG NƯỚC'],
  ['CROSS MEMBER', 'THANH NGANG'],
  ['GUSSET', 'TẤM GIA CỐ'],
  ['THRESHOLD PLATE', 'TẤM NGƯỠNG CỬA'],
  ['BEARING BRACKET', 'GIÁ ĐỠ'],
  ['FORK POCKET', 'HỐM NÂNG'],
  ['UNDERSTRUCTURE', 'KHUNG DƯỚI'],
  ['LASHING RINGS', 'VÒNG CHẶN HÀNG'],
  ['LASHING RING', 'VÒNG CHẶN HÀNG'],
  ['VENTILATORS', 'QUẠT THÔNG GIÓ'],
  ['VENTILATOR', 'QUẠT THÔNG GIÓ'],
  ['DECALS', 'NHÃN DÁN'],
  ['GENERAL MAINTENANCE', 'BẢO TRÌ CHUNG'],
  ['OPEN TOP CONTAINERS', 'CONTAINER MỞ TRÊN'],
  ['OPEN TOP CONTAINER', 'CONTAINER MỞ TRÊN'],
  ['ASSEMBLY', 'CỤM'],
  ['PLATES', 'TẤM'],
  ['PLATE', 'TẤM'],
  ['COMPLETE WITH COMPONENTS', 'ĐẦY ĐỦ LINH KIỆN'],
  ['COMPLETE WITHCOMPONENTS', 'ĐẦY ĐỦ LINH KIỆN'],
  ['FULL PROFILE', 'HÌNH DẠNG ĐẦY ĐỦ'],
  ['PARTIAL PROFILE', 'HÌNH DẠNG MỘT PHẦN'],
  ['COMPONENTS', 'LINH KIỆN'],
  ['COMPONENT', 'LINH KIỆN'],
  ['LABOUR RATE', 'ĐƠN GIÁ NHÂN CÔNG'],
  ['INTERIOR', 'BÊN TRONG'],
  ['EXTERIOR', 'BÊN NGOÀI'],
  ['FRONT', 'PHÍA TRƯỚC'],
  ['REAR', 'PHÍA SAU'],

  // Hành động / động từ
  ['DERUST AND PRIME', 'LÀM SẠCH GỈ VÀ SƠN LÓT'],
  ['STRAIGHTEN & WELD', 'NẮN THẲNG VÀ HÀN'],
  ['STRAIGHTEN AND WELD', 'NẮN THẲNG VÀ HÀN'],
  ['STRAIGHTEN & FASTEN', 'NẮN THẲNG VÀ GIA CỐ'],
  ['STRAIGHTEN AND FASTEN', 'NẮN THẲNG VÀ GIA CỐ'],
  ['FREE-UP', 'LÀM LỎNG'],
  ['FREE UP', 'LÀM LỎNG'],
  ['INSERT', 'LẮP CHÈN'],
  ['INSTALL', 'LẮP ĐẶT'],
  ['GROMETS', 'VÒNG GROMET'],
  ['GROMET', 'VÒNG GROMET'],
  ['FRIST', 'ĐẦU TIÊN'],
  ['PIECE', 'CHIẾC'],
  ['REPLACE', 'THAY THẾ'],
  ['SECTION', 'CẮT ĐOẠN'],
  ['STRAIGHTEN', 'NẮN THẲNG'],
  ['WELD', 'HÀN'],
  ['FUSE', 'HÀN CHẤP'],
  ['GRINDING', 'MÀI'],
  ['RESECURE', 'GIA CỐ LẠI'],
  ['DERUST', 'LÀM SẠCH GỈ'],
  ['PRIME', 'SƠN LÓT'],
  ['REPAIR', 'SỬA CHỮA'],
  ['PATCH', 'VÁ'],
  ['CLEAN', 'VỆ SINH'],
  ['REFIX', 'LẮP LẠI'],
  ['REMOVE', 'THÁO'],
  ['FASTEN', 'GIA CỐ'],
  ['CUT', 'CẮT'],
  ['BEND', 'UỐN'],
  ['DRESS', 'CHỈNH'],
  ['PAINT', 'SƠN'],
  ['FILL', 'ĐIỀN'],

  // Lượng từ / đơn vị / liên từ
  ['EACH ADDITIONAL', 'MỖI ĐOẠN BỔ SUNG THÊM'],
  ['FULL LENGTH', 'CHIỀU DÀI ĐẦY ĐỦ'],
  ['UP TO FIRST', 'ĐẦU TIÊN'],
  ['UP TO', 'ĐẾN'],
  ['FIRST', 'ĐẦU TIÊN'],
  ['ADDITIONAL', 'BỔ SUNG'],
  ['SQ. CM', 'CM VUÔNG'],
  ['SQ. IN.', 'IN VUÔNG'],
  ['SQ. IN', 'IN VUÔNG'],
  ['SQ. FT', 'FEET VUÔNG'],
  ['METERS', 'MÉT'],
  ['METER', 'MÉT'],
  ['FEET', 'FEET'],
  ['FOOT', 'FEET'],
  ['INCHES', 'INCH'],
  ['INCH', 'INCH'],
  ['HOUR', 'GIỜ'],
  ['MARTIAL', 'VẬT TƯ'],
  ['MATERIAL', 'VẬT TƯ'],
  ['N/A', 'KHÔNG ÁP DỤNG'],
  ['COMPLETE', 'HOÀN CHỈNH'],
  ['SIZE', 'KÍCH THƯỚC'],
  ['ONE', 'MỘT'],
  ['ON', 'TRÊN'],
  ['AND', 'VÀ'],
  ['EACH', 'MỖI'],
  ['PER', 'MỖI'],
]

const SORTED_GLOSSARY = GLOSSARY.slice().sort((a, b) => b[0].length - a[0].length)

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const VI_DETECT = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/

export function translateWithGlossary(text) {
  const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim()
  if (!raw) return ''
  let out = raw.toUpperCase()
  for (const [en, vi] of SORTED_GLOSSARY) {
    const pattern = new RegExp(`(?<![A-Z0-9])${escapeRegExp(en)}(?![A-Z0-9])`, 'g')
    out = out.replace(pattern, vi)
  }
  out = out
    .replace(/&/g, 'VÀ')
    .replace(/\s*\(\s*/g, ' (')
    .replace(/\s*\)/g, ')')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
  if (!VI_DETECT.test(out)) return ''
  const sentence = out.toLowerCase()
  return sentence.charAt(0).toUpperCase() + sentence.slice(1)
}

// Trả về { vi, via } — ưu tiên từ điển người dùng, sau đó từ điển thuật ngữ
export function autoTranslate(text, dictionary = {}) {
  const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim()
  if (!raw) return { vi: '', via: '' }
  const hit = dictionary[dictKey(raw)]
  if (hit !== undefined) {
    return { vi: String(hit).trim(), via: 'dictionary' }
  }
  const glossary = translateWithGlossary(raw)
  if (glossary) return { vi: glossary, via: 'glossary' }
  return { vi: '', via: '' }
}

// Dịch online qua MyMemory (không cần API key); trả về '' nếu lỗi/mạng không có
export async function translateOnline(text) {
  const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, 480)
  if (!raw) return ''
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(raw)}&langpair=en|vi`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) return ''
    const json = await res.json()
    const candidate = String(json?.responseData?.translatedData || json?.responseData?.translatedText || '').trim()
    if (!candidate || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(candidate)) return ''
    return candidate
  } catch {
    return ''
  } finally {
    clearTimeout(timer)
  }
}

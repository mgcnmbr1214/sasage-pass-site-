/**
 * ササゲパス 業務ボード
 *
 * 既存の見積もりフォーム（code.js / Index.html）には一切手を触れず、
 * 同じスプレッドシート上に案件管理用のタブを追加する。
 * Config / Responses シートは読み取りのみ。書き込みは行わない。
 */

const BOARD_SHEET_CASES = '案件ボード';
const BOARD_SHEET_CUSTOMERS = '顧客';
const BOARD_SHEET_MAILS = 'メール履歴';
const BOARD_SHEET_TEMPLATES = 'テンプレ';
const BOARD_SHEET_KNOWLEDGE = 'ナレッジ';
const BOARD_SHEET_SETTINGS = '設定';
const BOARD_SHEET_LOGS = 'ログ';

const BOARD_SOURCE_SHEET = 'Responses';

/**
 * ステータスは**作業の進み具合だけ**を表す。
 *
 * 「返信が要るか」は未返信列、「お客様の登録がどこまで済んだか」は登録状況列が持つ。
 * 3つを1列に詰め込んでいたころは、質問に普通に返信しただけで
 * 作業中の案件が「返信済」まで巻き戻っていた。
 */
const BOARD_STATUS_NEW = '問合せ';
const BOARD_STATUS_SIGNING = '支払い・署名待ち';
const BOARD_STATUS_WAITING_SHIP = '発送待ち';
const BOARD_STATUS_SHIPPED = '荷受待ち';
const BOARD_STATUS_WORKING = '作業中';
// 作業も納品も終えて、お客様の承認を待っている段階。
// **ここが無いと、まだ作業している案件と見分けられなかった。**
const BOARD_STATUS_REVIEW = '納品データ承認待ち';
const BOARD_STATUS_DONE = '返送済';
const BOARD_STATUS_CLOSED = '見送り';

/** 片づけた行の置き場。**消さずにここへ移す。** 理由は boardArchiveClosedCases に。 */
const BOARD_SHEET_ARCHIVE_CASES = '片づけた案件';
const BOARD_SHEET_ARCHIVE_CUSTOMERS = '片づけたお客様';
const BOARD_ARCHIVE_STAMP = '片づけた日';

const BOARD_STATUSES = [
  BOARD_STATUS_NEW, BOARD_STATUS_SIGNING, BOARD_STATUS_WAITING_SHIP,
  BOARD_STATUS_SHIPPED, BOARD_STATUS_WORKING, BOARD_STATUS_REVIEW,
  BOARD_STATUS_DONE, BOARD_STATUS_CLOSED
];

/**
 * 手を引いた案件。**見送りだけ。**
 *
 * 返送済は「終わり」ではない。案件行はそのお客様のもので、
 * 次のご依頼で使い続ける。返送のあとにこちらから連絡することもある。
 */
const BOARD_FINISHED_STATUSES = [BOARD_STATUS_CLOSED];

/**
 * そのステータスで次に動くのは誰か。案件ボードの「対応者」列に出す。
 * 未返信のメールがあるときは、案件がどこまで進んでいても「自分」になる。
 */
const BOARD_STATUS_OWNER = {
  '問合せ': 'お客様',
  '支払い・署名待ち': 'お客様',
  '発送待ち': 'お客様',
  '荷受待ち': '自分',
  '作業中': '自分',
  // 承認を待っている側はお客様
  '納品データ承認待ち': 'お客様',
  '返送済': '完了',
  '見送り': '完了'
};

/**
 * 旧名称 → 新名称。セットアップ時に既存の値を書き換える。
 *
 * 「返信済」「情報不足」「依頼確定前」はステータスから外した。
 * 前者は未返信列が、後の2つは登録状況列が受け持つ。
 */
const BOARD_STATUS_RENAMES = {
  '手続き待ち': BOARD_STATUS_SIGNING,
  '支払い情報登録・契約書署名待ち': BOARD_STATUS_SIGNING,
  '返信済': BOARD_STATUS_NEW,
  '情報不足': BOARD_STATUS_NEW,
  '依頼確定前': BOARD_STATUS_NEW,
  '依頼確定': BOARD_STATUS_WAITING_SHIP,
  '発送済み': BOARD_STATUS_SHIPPED
};

/**
 * お客様の登録状況。**案件ではなくお客様のもの**なので、
 * 案件行を次のご依頼で使い回してもそのまま引き継がれる。
 * 自動で計算して書き込む列なので、手では書き換えない。
 */
const BOARD_REG_UNKNOWN = '未確認';
const BOARD_REG_SHORT = '情報不足';
const BOARD_REG_OK = '情報OK';
const BOARD_REG_SIGNED = '契約済み';
/** 契約まで済んだお客様は、支払い・署名待ちを飛ばして発送待ちへ進む。 */
const BOARD_REG_DONE = [BOARD_REG_SIGNED];

/** 案件ボードの列。順序を変えたら docs/シート設計.md も更新すること。 */
const BOARD_CASE_HEADERS = [
  // 手前に置くのは、一覧で真っ先に知りたいこと。
  // **お客様がいつ送ったか（＝請求月の根拠）と、荷物がいまどこか。**
  '案件ID', 'ステータス', 'お客様の登録状況', '対応者', 'お客様', '発送完了日', '追跡番号',
  '予定点数', 'お預かり点数', '返送点数', '返送追跡番号',
  '納期予定（自）', '納期予定（至）', '次にやること',
  '未返信', '未請求の返送',
  '顧客ID', '依頼内容', '選択の控え', 'フォームの問い合わせ内容', '最新の受信メール', '最新の送信メール',
  '単価', '単価調整', '固定調整', '調整の理由', '請求見込み', '単価の内訳',
  '運送業者', '作業チーム共有', '案内メール作成日', '最終連絡日', 'メモ', '元回答行'
];

const BOARD_COL = {
  caseId: 1, status: 2, registration: 3, owner: 4, customer: 5, shippedAt: 6, tracking: 7,
  qty: 8, receivedQty: 9, shippedQty: 10, returnTracking: 11,
  dueFrom: 12, dueTo: 13, todo: 14,
  unreplied: 15, unbilled: 16,
  customerId: 17, detail: 18, selection: 19, formInquiry: 20, lastInbound: 21, lastOutbound: 22,
  unitPrice: 23, priceAdjust: 24, flatAdjust: 25, adjustNote: 26, estimate: 27, priceNote: 28,
  carrier: 29, teamNote: 30,
  guideDraftAt: 31, lastContact: 32, memo: 33, sourceRow: 34
};

/**
 * 次のご依頼で新しい行を作るとき、前の依頼から引き継ぐ値。
 *
 * **行は使い回さない。** 依頼ごとに1行を残すので、
 * 前回の日付や追跡番号が次の依頼に紛れ込むことがなくなった。
 */
const BOARD_CASE_CARRIED = ['customer', 'customerId', 'detail', 'selection', 'formInquiry', 'unitPrice', 'sourceRow'];

/**
 * 折りたたむ列。**いまは畳まない。**
 * 行をお客様ごとに畳むようにしたので、列まで畳むと折りたたみが二重になって分かりにくい。
 */
const BOARD_DETAIL_COLS = [];

/**
 * 埋められなかった案件を、**顔ぶれが変わったときだけ**記録に残す。
 *
 * 10分ごとに同じ13件が並ぶと、実行ログが読めなくなる。
 * 実際、シートが壊れた原因を追うときにこれが邪魔になった。
 */
function boardTraceSkipped_(skipped) {
  try {
    const list = skipped.slice().sort().join('、');
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(BOARD_PROP_SKIPPED_TRACE) === list) return;
    props.setProperty(BOARD_PROP_SKIPPED_TRACE, list);
    if (list) boardLog_('取込', '問い合わせ内容を埋められなかった案件: ' + list);
  } catch (err) {
    // 記録に失敗しても本体は止めない
  }
}

/** 案件ボードに載せる問い合わせ内容の最大文字数。全文はメール履歴で見る。 */
const BOARD_INQUIRY_MAX = 400;

const BOARD_CUSTOMER_HEADERS = [
  '顧客ID', '会社名・屋号', '担当者名', 'メールアドレス', '電話番号',
  'ストア名', '代表者名義', '請求先 郵便番号', '請求先 住所',
  '返送先 郵便番号', '返送先 住所', '返送先 宛名', '返送先 電話番号',
  '依頼内容', '月間予定数', '年間予定数', '初回ご依頼予定数', '初回ご依頼予定日', '単価', '初回問い合わせ日', '最終更新日', 'メモ', 'Square顧客ID',
  '登録請求書ID', '登録請求書の送付日',
  '契約書署名日', 'カード登録', '登録の確認日',
  '単価調整', '固定調整', '調整の理由', '依頼フォームの鍵', '依頼フォームURL'
];

const BOARD_CUSTOMER_COL = {
  id: 1, company: 2, name: 3, email: 4, tel: 5,
  storeName: 6, representative: 7, billZip: 8, billAddress: 9,
  returnZip: 10, returnAddress: 11, returnName: 12, returnTel: 13,
  detail: 14, monthly: 15, yearly: 16,
  firstQty: 17, firstDate: 18, unitPrice: 19, firstAt: 20, updatedAt: 21,
  memo: 22, squareId: 23,
  // 登録手数料の請求書はお客様に一度きり。案件ごとに持つものではない
  regInvoiceId: 24, regInvoiceSent: 25,
  signedAt: 26, card: 27, checkedAt: 28,
  priceAdjust: 29, flatAdjust: 30, adjustNote: 31, formKey: 32, formUrl: 33
};

/**
 * お客様ごとの割引・割増。請求書を作るときに効かせる。
 * 単価調整は1点あたりの増減、固定調整はその請求全体の増減。
 * **理由は請求書の明細に出す。** 何の値引きか分からない請求書は送れない。
 */
const BOARD_ADJUST_COLS = ['priceAdjust', 'flatAdjust', 'adjustNote'];

/**
 * 見積もり回答（T1）でお伺いする項目と、顧客タブの列の対応。
 * お客様の返信からこの見出しを探して自動で書き込む。
 */
const BOARD_CUSTOMER_INTAKE = [
  { label: 'ストア名', col: 'storeName' },
  // 個人事業主の方は空のことがある。不足としては数えない
  { label: '会社名', col: 'company', optional: true },
  { label: '代表者名義', col: 'representative' },
  { label: '請求先郵便番号', col: 'billZip' },
  { label: '請求先住所', col: 'billAddress' },
  { label: '返送先郵便番号', col: 'returnZip' },
  { label: '返送先住所', col: 'returnAddress' },
  { label: '返送先電話番号', col: 'returnTel' },
  { label: '宛名', col: 'returnName' },
  // 初回の見立て。案件ではなくお客様のものなので、ここで持つ
  { label: '初回ご依頼予定数', col: 'firstQty' },
  { label: '初回ご依頼予定日', col: 'firstDate' }
];

/**
 * 見積もり回答で伺う項目のうち、案件ごとに保管するもの。
 * **いまは無い。** 初回ご依頼予定数・予定日はお客様のものなので、顧客タブへ移した。
 */
const BOARD_CASE_INTAKE = [];

/** 取り込みで探す見出しの一覧。コロンを付け忘れた行を拾うときに使う。 */
const BOARD_INTAKE_LABELS = (function () {
  const set = {};
  BOARD_CUSTOMER_INTAKE.concat(BOARD_CASE_INTAKE).forEach(function (item) { set[item.label] = true; });
  return set;
})();

const BOARD_MAIL_HEADERS = [
  '日時', '顧客ID', 'お客様', '差出人', '件名', '受信本文',
  'AI初回案', '修正指示ログ', '返信文面', '状態', 'GmailスレッドID', '返信日時', '送信予定日時', '対応種別',
  'GmailメッセージID', '予約の控え'
];

/**
 * メール履歴の旧見出し → 新見出し。中身は動かさず、名前だけ付け替える。
 * 下書きは廃止した。画面から直接送るので、保存した日時＝返信した日時になる。
 */
const BOARD_MAIL_RENAMES = { '要約': '受信本文', '最終文面': '返信文面', '下書き保存日時': '返信日時' };

/** メール履歴で普段は畳んでおく列。文面そのものは畳まない。 */
const BOARD_MAIL_DETAIL_COLS = ['aiFirst', 'instructions', 'threadId', 'sentAt', 'messageId', 'hold'];

const BOARD_MAIL_COL = {
  date: 1, customerId: 2, customerName: 3, from: 4, subject: 5, summary: 6,
  aiFirst: 7, instructions: 8, finalText: 9, status: 10,
  threadId: 11, sentAt: 12, sendAt: 13, responseType: 14, messageId: 15, hold: 16
};

/**
 * 対応の種類。どの状況での回答かによって、案件ステータスの変化と
 * メール以外に必要な処理が変わる。
 */
const BOARD_RESPONSE_TYPES = [
  {
    id: 'REPLY', name: '通常の返信（AIが問い合わせ内容に応じて回答します）',
    template: '', status: '', fields: [], invoice: false, requires: []
  },
  {
    id: 'T1', name: '見積もり回答（料金・納期の目安・ご利用条件をお伝えします）',
    template: 'T1', status: '', fields: [], invoice: false, requires: []
  },
  {
    // 追跡番号をいただいたあとに送る。**2回目以降はこれが依頼確定の代わり**。
    // 発送先も支払い方法も、依頼フォームとSquareが受け持つ
    id: 'T3', name: 'ご依頼を承りました（納期のご案内）',
    template: 'T3', status: '',
    fields: ['dueFrom', 'dueTo', 'qty'], invoice: false,
    requires: ['dueFrom'],
    stamp: 'guideDraftAt'
  },
  {
    id: 'T4', name: '手続き完了（支払いと署名の確認をお伝えし、発送をご案内します）',
    template: 'T4', status: '発送待ち', fields: ['signedAt'], invoice: false, requires: []
  },
  {
    id: 'T5', name: '手続きの催促（支払い・署名がお済みでない方へご確認をお願いします）',
    template: 'T5', status: '', fields: [], invoice: false, requires: []
  },
  {
    id: 'T6', name: '発送の催促（発送状況の確認と、追跡番号のご連絡をお願いします）',
    template: 'T6', status: '', fields: [], invoice: false, requires: []
  },
  {
    id: 'T7', name: 'お預かり完了（商品の到着と点数をお知らせし、納期の目安を再度お伝えします）',
    // 点数が変われば納期も動く。**この場で直せないと、古い納期のまま送ってしまう。**
    // 実際に、追加分を受け取って点数が増えたときに直す場所が無かった
    template: 'T7', status: '作業中',
    fields: ['receivedQty', 'dueFrom', 'dueTo'], invoice: false, requires: []
  },
  {
    id: 'T8', name: '作業完了・データ納品（納品リンクを共有し、返送とデータ保管についてお伝えします）',
    // **どちらか片方だけのこともある。** 採寸をご依頼でなければ商品画像だけ。
    // そのため requires には入れない。両方空なら文面に目印が残り、送信で止まる
    template: 'T8', status: BOARD_STATUS_REVIEW,
    fields: ['deliveryPhotoUrl', 'deliveryMeasureUrl'], invoice: false, requires: []
  },
  {
    id: 'T9', name: '返送開始のお知らせ（返送の連絡。この送信が月々のご請求の対象になります）',
    template: 'T9', status: BOARD_STATUS_DONE,
    fields: ['shipQty', 'shipCarrier', 'shipTracking'], invoice: false,
    requires: ['shipQty', 'shipTracking'],
    shipment: true
  }
];

/**
 * 納品リンクの段落を組み立てる。
 *
 * **商品画像だけのことも、採寸データも一緒のこともある。** 片方が空のときに
 * 見出しだけ残ると不自然なので、入っているものだけで文章ごと作り分ける。
 * どちらも空のときは目印を返す。**そのまま送ろうとすると送信で止まる。**
 */
function boardDeliveryBlock_(photoUrl, measureUrl) {
  const photo = String(photoUrl || '').trim();
  const measure = String(measureUrl || '').trim();
  if (!photo && !measure) return '　【ここに納品データのURLを貼ってください】';

  const lines = [];
  if (photo && measure) {
    lines.push('商品画像と採寸データを、下記のリンクよりご確認ください。');
    lines.push('');
    lines.push('　商品画像　：' + photo);
    lines.push('　採寸データ：' + measure);
  } else if (photo) {
    lines.push('商品画像を、下記のリンクよりご確認ください。');
    lines.push('');
    lines.push('　商品画像：' + photo);
  } else {
    lines.push('採寸データを、下記のリンクよりご確認ください。');
    lines.push('');
    lines.push('　採寸データ：' + measure);
  }
  return lines.join(String.fromCharCode(10));
}

/**
 * 差し込みでは埋められず、人が書くしかない箇所の目印。
 * 残ったまま送ろうとすると止める。
 */
const BOARD_TEMPLATE_PLACEHOLDER = /【ここに[^】]*】/;

/** 対応種別ごとに出す入力欄の定義。 */
const BOARD_CASE_FIELDS = {

  dueFrom: { label: '納期予定（自）', type: 'date', col: 'dueFrom' },
  dueTo: { label: '納期予定（至）', type: 'date', col: 'dueTo' },
  qty: { label: '予定点数', type: 'number', col: 'qty' },
  // お預かりして実際に数えた点数。ご申告と違うことは珍しくないので、別の列に残す
  receivedQty: { label: 'お預かり点数', type: 'number', col: 'receivedQty' },
  // 署名日はお客様のもの。顧客タブへ書く（案件ボードには置かない）
  signedAt: { label: '署名・支払確認日', type: 'date', customerCol: 'signedAt' },
  // 返送の追跡番号は返送履歴だけに残す。
  // 案件ボードの「追跡番号」はお客様から弊社への発送のものなので、上書きしない
  shipQty: { label: '返送した点数', type: 'number', col: 'shippedQty' },
  // 追跡のURLは業者ごとに違う。**番号だけでは確認先を出せない**
  shipCarrier: { label: '返送の運送業者', type: 'select', optionsFrom: 'carriers', col: '' },
  shipTracking: { label: '返送の追跡番号', type: 'text', col: '' },
  // 納品リンク。入れたぶんだけ文面に並ぶ。案件ボードには列を作らない
  deliveryPhotoUrl: { label: '商品画像のURL', type: 'url', col: '' },
  deliveryMeasureUrl: { label: '採寸データのURL（採寸のご依頼がなければ空のまま）', type: 'url', col: '' }
};

/**
 * メール履歴に残っている「対応種別」の旧名称を新しい名称に付け替える。
 *
 * 名称は対応種別を引き当てる鍵になっている。旧名称のままだと、
 * 過去の行を「対応を選ぶ」で開いたときに種別が未選択に戻ってしまう。
 */
const BOARD_RESPONSE_TYPE_RENAMES = {
  '依頼確定・2回目以降（受付開始日・納期を回答し、発送をご案内します）':
    'ご依頼を承りました（納期のご案内）',
  '依頼確定（受付開始日・納期を回答し、依頼内容・支払い・発送に関する事項を伝えます）':
    '依頼確定・初回（受付開始日・納期に加え、支払い方法の登録と発送をご案内します）',
  '案内メール（依頼確定時）':
    '依頼確定・初回（受付開始日・納期に加え、支払い方法の登録と発送をご案内します）'
};

function boardMigrateResponseTypes_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_MAILS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const range = sheet.getRange(2, BOARD_MAIL_COL.responseType, sheet.getLastRow() - 1, 1);
  const values = range.getValues();
  let changed = 0;
  const next = values.map(function (row) {
    const name = String(row[0] || '').trim();
    if (BOARD_RESPONSE_TYPE_RENAMES[name]) { changed++; return [BOARD_RESPONSE_TYPE_RENAMES[name]]; }
    return [row[0]];
  });
  if (changed > 0) {
    range.setValues(next);
    boardLog_('移行', '対応種別の名称を ' + changed + ' 件更新しました');
  }
  return changed;
}

function boardFindResponseTypeByName_(name) {
  const key = String(name || '').trim();
  if (!key) return null;
  for (let i = 0; i < BOARD_RESPONSE_TYPES.length; i++) {
    if (BOARD_RESPONSE_TYPES[i].name === key) return BOARD_RESPONSE_TYPES[i];
  }
  return null;
}

function boardFindResponseType_(id) {
  for (let i = 0; i < BOARD_RESPONSE_TYPES.length; i++) {
    if (BOARD_RESPONSE_TYPES[i].id === id) return BOARD_RESPONSE_TYPES[i];
  }
  return null;
}

/**
 * 返送履歴。「返送開始のお知らせ」を送るたびに1行増える、**請求の根拠になる台帳**。
 *
 * 案件行は次の依頼で使い回すため、依頼内容・単価・納期はいずれ上書きされる。
 * 請求の根拠が消えないよう、**返送した時点の値をここに凍結する**。
 */
const BOARD_SHEET_SHIPMENTS = '返送履歴';
const BOARD_SHIPMENT_HEADERS = [
  '送信日時', '案件ID', '顧客ID', 'お客様', '点数', '単価', '固定調整', '金額（税抜）',
  '単価の内訳', '返送追跡番号', '返送運送業者',
  '状態', '請求月', 'Square請求書ID', '依頼内容', 'お客様の発送完了日', '納期予定', '件名', '本文',
  'GmailスレッドID', 'GmailメッセージID'
];
const BOARD_SHIPMENT_COL = {
  date: 1, caseId: 2, customerId: 3, customer: 4, qty: 5, unitPrice: 6, flatAdjust: 7, amount: 8,
  priceNote: 9, tracking: 10, carrier: 11,
  status: 12, billingMonth: 13, invoiceId: 14, detail: 15, startDate: 16, due: 17,
  subject: 18, body: 19, threadId: 20, messageId: 21
};
const BOARD_SHIPMENT_WIDTHS = {
  date: 130, caseId: 80, customerId: 70, customer: 150, qty: 70, unitPrice: 80,
  flatAdjust: 80, amount: 100, priceNote: 260,
  tracking: 140, status: 110, billingMonth: 90, invoiceId: 120, detail: 200, startDate: 95,
  due: 130, subject: 220, body: 320, threadId: 120, messageId: 120
};
/** 普段は畳んでおく列。 */
const BOARD_SHIPMENT_DETAIL_COLS = ['detail', 'startDate', 'due', 'threadId', 'messageId'];

/** 返送1件の請求の進み具合。 */
/** 下書きを使っていた時代の名残。移行でだけ使う。 */
const SHIP_STATUS_DRAFT = '下書き';
const SHIP_STATUS_SENT = '送信済';
const SHIP_STATUS_INVOICED = '請求書作成済';
const SHIP_STATUS_BILLED = '請求済';
const SHIP_STATUS_PAID = '支払い済';
/** 請求の対象になる状態。送っていない返送は請求しない。 */
const BOARD_SHIPMENT_BILLABLE = [SHIP_STATUS_SENT];
/** 案件ボードの「未請求の返送」に出す状態。 */
const BOARD_SHIPMENT_UNBILLED = [SHIP_STATUS_SENT, SHIP_STATUS_INVOICED];

/**
 * 請求書。月に一度、未請求の返送をお客様ごとにまとめて1行になる。
 * Squareでの送信と入金は、10分ごとの自動チェックで取り込む。
 */
const BOARD_SHEET_INVOICES = '請求書';
const BOARD_INVOICE_HEADERS = [
  '請求月', '顧客ID', 'お客様', '対象の返送', '点数計', '金額（税抜）', '状態',
  '作成日', '送信日', '支払日', 'Square請求書ID', 'Square画面'
];
const BOARD_INVOICE_COL = {
  month: 1, customerId: 2, customer: 3, targets: 4, qty: 5, amount: 6, status: 7,
  createdAt: 8, sentAt: 9, paidAt: 10, invoiceId: 11, url: 12
};
const BOARD_INVOICE_WIDTHS = {
  month: 90, customerId: 70, customer: 150, targets: 220, qty: 70, amount: 110, status: 110,
  createdAt: 95, sentAt: 95, paidAt: 95, invoiceId: 130, url: 90
};

const INVOICE_STATUS_DRAFT = '下書き';
const INVOICE_STATUS_SENT = '送信済';
const INVOICE_STATUS_PAID = '支払い済';
const INVOICE_STATUS_CANCELED = '取消';

const BOARD_SHEET_EXAMPLES = '返信実例';
const BOARD_EXAMPLE_HEADERS = ['日時', '顧客', '件名', 'AI初回案', '修正指示', '最終文面', '抽出した方針'];
/**
 * テンプレシートは縦横を入れ替えた構成。
 * 1列目が項目名、2列目以降が1通ずつのメールになり、横に並べて見比べられる。
 *
 *        A      B         C         D …
 *   1  項目    T1        T2        T4
 *   2  名称    見積…      案内…      手続…
 *   3  件名    【ササ…    【ササ…    【ササ…
 *   4  本文    （高さ500px固定）
 *   5  備考
 */
const BOARD_TEMPLATE_ROWS = ['項目', '名称', '件名', '本文', '備考'];
const BOARD_TEMPLATE_ROW = { id: 1, name: 2, subject: 3, body: 4, note: 5 };
const BOARD_TEMPLATE_BODY_HEIGHT = 500;
const BOARD_TEMPLATE_COL_WIDTH = 360;
const BOARD_KNOWLEDGE_HEADERS = ['分類', '内容', '更新日'];
const BOARD_SETTINGS_HEADERS = ['項目', '値', '説明'];
const BOARD_LOG_HEADERS = ['日時', '種別', '内容'];

/** Responses シートの見出し候補。列の位置ではなく見出し名で解決する。 */
const BOARD_SOURCE_FIELDS = {
  date: ['送信日時', 'タイムスタンプ'],
  company: ['会社名', '会社名・屋号', '貴社名 / 屋号名'],
  name: ['お名前', 'ご担当者名', '担当者名'],
  email: ['メールアドレス', 'メール'],
  tel: ['電話番号', 'お電話番号'],
  monthly: ['月間予定数', '月間の依頼予定数量'],
  yearly: ['年間予定数', '年間の依頼予定数量'],
  detail: ['選択内容'],
  unitPrice: ['概算単価'],
  inquiry: ['問い合わせ内容', 'お問い合わせ・ご要望', 'お問い合わせ内容・補足', 'ご要望', '備考']
};

/**
 * メール履歴の「状態」を手で変えたら、案件ボードの未返信をすぐ合わせる。
 *
 * インストール型のトリガーから呼ぶ（`boardEnsureEditTrigger_`）。
 * 簡易トリガーの `onEdit` は権限が限られていて静かに失敗することがあるため、使わない。
 */
function boardOnEditInstalled_(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();

  if (sheet.getName() !== BOARD_SHEET_MAILS) return;
  if (e.range.getRow() < 2) return;

  const first = e.range.getColumn();
  const last = first + e.range.getNumColumns() - 1;
  if (BOARD_MAIL_COL.status < first || BOARD_MAIL_COL.status > last) return;

  boardRefreshUnreplied_(SpreadsheetApp.getActiveSpreadsheet());
}

/** 編集を検知するトリガーを1つだけ用意する。 */
function boardEnsureEditTrigger_(ss) {
  let found = false;
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() !== 'boardOnEditInstalled_') return;
    if (found) { ScriptApp.deleteTrigger(trigger); return; }
    found = true;
  });
  if (found) return;
  ScriptApp.newTrigger('boardOnEditInstalled_').forSpreadsheet(ss).onEdit().create();
  boardLog_('セットアップ', 'メール履歴の編集を検知するトリガーを登録しました');
}

function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('ササゲパス')
    .addItem('対応を選ぶ', 'mailOpenReviewPanel')
    .addItem('新着を今すぐ確認する', 'mailCheckNow')
    .addItem('今月の請求に入る返送を確認する', 'squarePreviewMonthlyInvoices')
    .addItem('今月の請求書を作成', 'squareCreateMonthlyInvoices')
    .addSeparator()
    .addSubMenu(ui.createMenu('別途対応メニュー')
      .addItem('受付開始日・納期・点数だけを入力する', 'boardOpenPanel')
      .addItem('初回登録の請求書だけを作成・送信する', 'squareOpenFlow'))
    .addSubMenu(ui.createMenu('設定')
      .addItem('動作状況を確認する', 'mailShowStatus')
      .addItem('初期セットアップ', 'boardSetup')
      .addSeparator()
      .addItem('Anthropic APIキーを登録する', 'mailSetApiKey')
      .addItem('新着メールの自動確認を開始する', 'mailStartAutoCheck')
      .addItem('新着メールの自動確認を停止する', 'mailStopAutoCheck')
      .addSeparator()
      .addItem('Squareトークンを登録する', 'squareSetToken')
      .addItem('過去の請求書の設定を読み取る', 'squareInspectTemplate')
      .addSeparator()
      .addItem('フォーム回答だけを取り込む', 'boardImportResponses')
      .addItem('見送りの案件を片づける', 'boardArchiveClosedCases')
      .addItem('顧客・案件を作り直す', 'boardRebuild'))
    .addToUi();
}

// ------------------------------------------------------------
// 初期セットアップ
// ------------------------------------------------------------

function boardSetup() {
  const startedAt = new Date().getTime();
  boardUseCurrentColumns_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  boardWithLayoutLock_(function () {
    boardMigrateCases_(ss);
    boardMigrateCustomers_(ss);
    // **見出しを書き直す前に列をそろえる。** 順番を逆にすると中身がずれる
    boardRepairShipmentShift_(ss);
    boardMigrateShipments_(ss);
    boardNormalizeBillingMonth_(ss);
  });
  // 移行で列が動いている可能性があるため、必ず読み直してから先へ進む。
  // **そろわなければ、ここで止める。** 別の列を読み書きしたまま進むと、
  // 中身がまるごと入れ替わる。実際にそれで案件ボードが壊れた
  if (!boardSyncColumns_(ss.getSheetByName(BOARD_SHEET_CASES))) {
    const missing = boardMissingCaseHeaders_(ss.getSheetByName(BOARD_SHEET_CASES));
    boardLog_('②エラー', '案件ボードの見出しがそろわないため、初期セットアップを中止しました。' +
      '不足している見出し: ' + missing.join('、'));
    SpreadsheetApp.getUi().alert('初期セットアップを中止しました',
      '案件ボードの見出しがそろっていません。' + String.fromCharCode(10) +
      '不足: ' + missing.join('、') + String.fromCharCode(10) + String.fromCharCode(10) +
      'このまま進めると別の列に書き込んでしまうため、何もせずに止めました。',
      SpreadsheetApp.getUi().ButtonSet.OK);
    return;
  }

  // 列がずれたまま書き込まれた行があれば、ここで並べ直す
  boardRepairScrambledRows_(ss);

  // 片づけ先の見出しが、シートの実際の並びと食い違っていたら直す
  boardRepairArchiveHeaders_(ss);

  // **お客様の付け替えは、書式や数式を入れ直す前に済ませる。**
  // あとに回すと、未返信や対応者を古い顧客IDのまま計算してしまう
  let renumbered = 0;
  try {
    renumbered = boardRepairDuplicateCustomers_(ss);
  } catch (err) {
    boardLog_('②エラー', '重なった顧客IDの見直しに失敗: ' + err.message);
  }
  try {
    boardFillMissingCompanyOnce_(ss);
  } catch (err) {
    boardLog_('②エラー', '屋号の補いに失敗: ' + err.message);
  }
  try {
    boardRelabelContactInquiries_(ss);
  } catch (err) {
    boardLog_('②エラー', '問い合わせ窓口の見分けの直しに失敗: ' + err.message);
  }
  try {
    boardClearForeignMailCells_(ss);
  } catch (err) {
    boardLog_('②エラー', 'よそのお客様のメール本文の掃除に失敗: ' + err.message);
  }

  boardSetupSheet_(ss, BOARD_SHEET_CASES, BOARD_CASE_HEADERS);
  boardSetupSheet_(ss, BOARD_SHEET_CUSTOMERS, BOARD_CUSTOMER_HEADERS, [80, 170, 120, 220, 130]);
  boardSetupSheet_(ss, BOARD_SHEET_MAILS, BOARD_MAIL_HEADERS);
  boardSetupSheet_(ss, BOARD_SHEET_EXAMPLES, BOARD_EXAMPLE_HEADERS, [140, 150, 240, 300, 260, 300, 320]);
  boardSetupSheet_(ss, BOARD_SHEET_SHIPMENTS, BOARD_SHIPMENT_HEADERS);
  boardSetupSheet_(ss, BOARD_SHEET_INVOICES, BOARD_INVOICE_HEADERS);
  boardSetupTemplates_(ss);
  boardSetupSheet_(ss, BOARD_SHEET_KNOWLEDGE, BOARD_KNOWLEDGE_HEADERS, [140, 560, 100]);
  boardSetupSheet_(ss, BOARD_SHEET_SETTINGS, BOARD_SETTINGS_HEADERS, [220, 300, 340]);
  boardSetupSheet_(ss, BOARD_SHEET_LOGS, BOARD_LOG_HEADERS, [150, 100, 500]);

  boardApplyCaseFormatting_(ss.getSheetByName(BOARD_SHEET_CASES));
  boardRefreshFormulas_(ss.getSheetByName(BOARD_SHEET_CASES));
  boardMigrateSettings_(ss.getSheetByName(BOARD_SHEET_SETTINGS));
  boardSeedSettings_(ss.getSheetByName(BOARD_SHEET_SETTINGS));
  boardSeedKnowledge_(ss.getSheetByName(BOARD_SHEET_KNOWLEDGE));

  boardOrderSheets_(ss);
  boardHideSourceSheets_(ss);
  try {
    boardEnsureEditTrigger_(ss);
  } catch (err) {
    boardLog_('②エラー', '編集トリガーの登録に失敗: ' + err.message);
  }

  const casesBefore = boardCountCases_(ss);
  const brokenFixed = boardRepairBrokenCases_(ss);
  const deduped = boardDedupeCases_(ss);
  const repaired = boardMigrateMails_(ss);
  const mailDeduped = boardDedupeMails_(ss);
  const imported = boardImportResponses_(ss);
  let stripped = 0;
  try {
    stripped = boardStripMonthlyFromDetail_(ss);
  } catch (err) {
    boardLog_('②エラー', '月間予定数の削除に失敗: ' + err.message);
  }
  let shared = 0;
  try {
    shared = boardBackfillTeamNotes_(ss);
  } catch (err) {
    boardLog_('②エラー', '作業チーム共有の作成に失敗: ' + err.message);
  }
  let redated = 0;
  try {
    redated = boardRepairShippedDates_(ss);
  } catch (err) {
    boardLog_('②エラー', '発送完了日の見直しに失敗: ' + err.message);
  }

  try {
    boardRefreshCustomerNotes_(ss);
  } catch (err) {
    boardLog_('②エラー', 'お客様欄のメモ更新に失敗: ' + err.message);
  }
  try {
    boardBackfillGuideDate_(ss);
  } catch (err) {
    boardLog_('②エラー', '案内メール作成日の補完に失敗: ' + err.message);
  }

  try {
    boardMigrateIntakeLabels_(ss);
  } catch (err) {
    boardLog_('②エラー', '依頼内容の呼び方の統一に失敗: ' + err.message);
  }
  try {
    // 読み取りの条件を直しても、記録済みのメールには反映されない。ここで見直す。
    // **ステータスの見直しより先に行う。** 顧客情報が埋まる前に判定すると、
    // 情報がそろっているのに「情報不足」のまま残る
    boardBackfillIntake_(ss);
  } catch (err) {
    boardLog_('②エラー', '顧客情報の補完に失敗: ' + err.message);
  }

  // ここから先は、10分ごとの自動チェックでも同じことをする。
  // **時間切れで途中終了させない。** 残り時間が尽きたら飛ばし、あとを自動チェックに任せる
  const deferred = [];
  const step = function (label, fn) { boardSetupStep_(startedAt, label, deferred, fn); };

  try {
    boardRestorePastRequests_(ss);
  } catch (err) {
    boardLog_('②エラー', '過去のご依頼の復元に失敗: ' + err.message);
  }
  step('案件の並べ替え', function () { boardArrangeCases_(ss, true); });
  step('依頼フォームの鍵とURL', function () { boardIssueFormKeys_(ss); boardRefreshFormUrls_(ss); });
  step('返送した点数の記入', function () { boardBackfillShippedCount_(ss); });
  step('選択の控えの復元', function () { priceRestoreSelections_(ss); });
  step('IDの整理', function () { priceTidyIds_(ss); });
  // **表を書き出す前に段をそろえる。** 逆にすると、古い段のまま書き出してしまう
  step('数量割引の段', function () { priceMigrateTiers_(); });
  step('割引の控え', function () { priceSyncLegacyDiscounts_(); });
  step('混雑の注意書き', function () { priceMigrateBusyNotice_(); });
  step('年間予定数の埋め戻し', function () { boardBackfillYearly_(ss); });
  step('料金設計タブ', function () { priceRenderSheet_(ss); });
  step('割引・割増の見直し', function () { boardRepairCustomerAdjust_(ss); });
  step('返送記録の取りこぼし', function () { boardRestoreShipments_(ss); });
  step('過去の案件の埋め戻し', function () { boardBackfillPastCases_(ss); });
  step('単価の計算', function () { priceRefreshUnitPrices_(ss); });

  // 移行は一度きり。飛ばすと次回まで直らないので、必ず実行する
  try {
    boardMigrateShipmentDrafts_(ss);
    boardMigrateShipments_(ss);
    boardMigrateShipmentAmounts_(ss);
    boardMigrateResponseTypes_(ss);
  } catch (err) {
    boardLog_('②エラー', '返送履歴・対応種別の移行に失敗: ' + err.message);
  }

  let restated = 0;
  step('署名とカードの確認', function () { squareRefreshRegistrations(ss); });
  step('お客様の登録状況の更新', function () { restated = boardRefreshRegistration_(ss); });
  step('返信文面の照合', function () {
    // Gmailから直接返信した分を拾い、返信文面の食い違いも直す
    mailRefreshSentStatus_(ss);
    mailSyncSentReplies_(ss);
  });
  step('メール履歴の整形', function () {
    // 行の増減がすべて終わったあとに実行する
    boardApplyMailFormatting_(ss.getSheetByName(BOARD_SHEET_MAILS));
  });

  // **理由の分からない減りを見逃さない。** 削除する処理はすべて記録を残すので、
  // 記録が無いのに減っていたら、どこかがおかしい
  const casesAfter = boardCountCases_(ss);
  const lost = casesBefore + imported - brokenFixed - deduped - casesAfter;
  if (lost > 0) {
    boardLog_('②エラー', '案件が ' + lost + ' 件、記録のないまま減っています（' +
      casesBefore + '件 → ' + casesAfter + '件）。バックアップをご確認ください');
  }

  boardLog_('セットアップ', '初期セットアップを実行しました（取込 ' + imported + ' 件）' +
    (deferred.length > 0 ? '／自動チェックに回した処理: ' + deferred.join('、') : ''));

  SpreadsheetApp.getUi().alert(
    'セットアップが完了しました。' + '\n\n' +
    'フォーム回答の取り込み：' + imported + ' 件' +
    (brokenFixed > 0 ? '\n列がずれた案件を削除：' + brokenFixed + ' 件' : '') +
    (deduped > 0 ? '\n重複した案件を削除：' + deduped + ' 件' : '') +
    (repaired > 0 ? '\nメール履歴の列ずれを修復：' + repaired + ' 件' : '') +
    (mailDeduped > 0 ? '\n重複したメール履歴を削除：' + mailDeduped + ' 件' : '') +
    (stripped > 0 ? '\n依頼内容から月間予定数を削除：' + stripped + ' 件' : '') +
    (shared > 0 ? '\n作業チーム共有を作成：' + shared + ' 件' : '') +
    (redated > 0 ? '\n発送完了日の修正：' + redated + ' 件' : '') +
    (renumbered > 0 ? '\n重なった顧客IDの振り直し：' + renumbered + ' 件' : '') +
    (restated > 0 ? '\nお客様の登録状況の更新：' + restated + ' 件' : '') +
    (deferred.length > 0
      ? '\n\n時間の都合で、次の処理は10分以内の自動チェックに回しました。' +
        '\n　' + deferred.join('\n　')
      : '') +
    '\n\n「案件ボード」タブをご確認ください。'
  );
}

/** 初期セットアップに使ってよい時間。Google側の上限（6分）より手前で切り上げる。 */
const BOARD_PROP_WEB_APP_URL = 'BOARD_WEB_APP_URL';

/** 前回ログに出した「埋められなかった案件」の顔ぶれ。同じなら書かない。 */
const BOARD_PROP_SKIPPED_TRACE = 'BOARD_SKIPPED_TRACE';

/**
 * 依頼フォームをお客様にお見せするときのURLの土台。
 *
 * 空なら、Apps Script のURLをそのままお送りする。
 * `https://sasagepass.com/order/` を入れると、そちらでお見せする形に切り替わる。
 * **すでにお送りしたURLも、そのまま使える。** 中身は同じものを見に行くため。
 */
const BOARD_PROP_FORM_BASE_URL = 'BOARD_FORM_BASE_URL';

const BOARD_SETUP_BUDGET_MS = 3.5 * 60 * 1000;

/**
 * 自動チェックでも行う処理を、時間が残っていれば実行する。
 *
 * **途中で強制終了させないための仕組み。** 6分を超えるとGoogleが実行を打ち切り、
 * どこまで終わったのか分からないまま止まる。移行の途中で切れると危ない。
 * 残り時間が尽きたぶんは飛ばし、何を飛ばしたかを画面とログに残す。
 */
function boardSetupStep_(startedAt, label, deferred, fn) {
  if (new Date().getTime() - startedAt > BOARD_SETUP_BUDGET_MS) {
    deferred.push(label);
    return;
  }
  try {
    fn();
  } catch (err) {
    boardLog_('②エラー', label + 'に失敗: ' + err.message);
  }
}

/** 旧レイアウトからの移行。列の増減を伴うため、見出し書き換えより先に実行する。 */
function boardMigrateCases_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastColumn() < 10) return;

  let headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });

  const invoiceUrl = headers.indexOf('請求書URL');
  if (invoiceUrl >= 0) {
    sheet.deleteColumn(invoiceUrl + 1);
    boardLog_('移行', '請求書URL 列を削除しました');
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map(function (h) { return String(h || '').trim(); });
  }

  const due = headers.indexOf('納期予定');
  if (due >= 0) {
    sheet.getRange(1, due + 1).setValue('納期予定（自）');
    sheet.insertColumnAfter(due + 1);
    sheet.getRange(1, due + 2).setValue('納期予定（至）');
    boardLog_('移行', '納期予定を（自）（至）の2列に分割しました');
  }

  headers = boardInsertColumnAfter_(sheet, headers, 'ステータス', 'お客様の登録状況');
  headers = boardInsertColumnAfter_(sheet, headers, 'ステータス', '対応者');
  headers = boardInsertColumnAfter_(sheet, headers, '次にやること', '未返信');
  headers = boardInsertColumnAfter_(sheet, headers, '未返信', '未請求の返送');

  // 対応不要はメール履歴側へ移した
  const dismiss = headers.indexOf('対応不要');
  if (dismiss >= 0) {
    sheet.deleteColumn(dismiss + 1);
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map(function (h) { return String(h || '').trim(); });
    boardLog_('移行', '案件ボードの 対応不要 列を削除しました（メール履歴へ移動）');
  }

  // 受付開始日は使わなくなった。納期の目安はメールでお伝えする
  const startCol = headers.indexOf('受付開始日');
  if (startCol >= 0) {
    sheet.deleteColumn(startCol + 1);
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map(function (h) { return String(h || '').trim(); });
    boardLog_('移行', '案件ボードの 受付開始日 列を削除しました');
  }
  headers = boardRenameColumn_(sheet, headers, '最新のお問い合わせ内容', 'フォームの問い合わせ内容');
  headers = boardRenameColumn_(sheet, headers, '最新のメール内容', '最新の受信メール');
  headers = boardInsertColumnAfter_(sheet, headers, '依頼内容', 'フォームの問い合わせ内容');
  headers = boardInsertColumnAfter_(sheet, headers, 'フォームの問い合わせ内容', '最新の受信メール');
  headers = boardInsertColumnAfter_(sheet, headers, '最新の受信メール', '最新の送信メール');
  headers = boardInsertColumnAfter_(sheet, headers, '追跡番号', '作業チーム共有');

  // 点数は3段階。お客様のご申告 → お預かりして数えた数 → 実際に返送した数。
  // ひとつの列で上書きしていたので、**数が合わないときに どこで変わったのか追えなかった**
  headers = boardInsertColumnAfter_(sheet, headers, '予定点数', 'お預かり点数');
  headers = boardInsertColumnAfter_(sheet, headers, 'お預かり点数', '返送点数');
  // 返送した荷物が着いたかを、案件ボードだけで追えるようにする
  headers = boardInsertColumnAfter_(sheet, headers, '返送点数', '返送追跡番号');

  // 割引・割増は、お客様にずっと効くもの（顧客タブ）と、その依頼だけのもの（ここ）がある。
  // **理由を一緒に置く。** 何の値引きか分からない請求書は送れない
  headers = boardInsertColumnAfter_(sheet, headers, '単価', '単価調整');
  headers = boardInsertColumnAfter_(sheet, headers, '単価調整', '固定調整');
  headers = boardInsertColumnAfter_(sheet, headers, '固定調整', '調整の理由');
  headers = boardInsertColumnAfter_(sheet, headers, '調整の理由', '請求見込み');

  // 依頼内容は人が読む文。**料金を計算し直すには、選ばれた項目のIDが要る。**
  // メニュー名を変えただけで単価が引けなくなる、ということが起きないように
  headers = boardInsertColumnAfter_(sheet, headers, '依頼内容', '選択の控え');

  // 単価がどう決まったのかを残す。**あとから「なぜこの金額か」を説明できるように**
  headers = boardInsertColumnAfter_(sheet, headers, '請求見込み', '単価の内訳');
  // 数量割引の段は、お客様が発送した月で決まる。こちらの都合で動かせないように
  headers = boardInsertColumnAfter_(sheet, headers, '追跡番号', '発送完了日');

  // 登録手数料の請求書は、お客様に一度きり。案件ごとに持つものではない
  headers = boardMoveRegistrationInvoice_(ss, sheet, headers);

  // 契約書は請求書の作成時にその場で添付するため、事前作成の記録は不要になった
  const contract = headers.indexOf('契約書作成日');
  if (contract >= 0) {
    sheet.deleteColumn(contract + 1);
    boardLog_('移行', '契約書作成日 列を削除しました');
  }

  // **並びの表に足した列は、ここで必ず補う。**
  // 上の一本ずつの挿し込みを書き忘れると、見出しがそろわないまま
  // 以降の処理が別の列を読み書きする。実際にそれで案件ボードが壊れた
  BOARD_CASE_HEADERS.forEach(function (name, i) {
    if (i === 0 || headers.indexOf(name) >= 0) return;
    if (headers.indexOf(BOARD_CASE_HEADERS[i - 1]) < 0) return;
    headers = boardInsertColumnAfter_(sheet, headers, BOARD_CASE_HEADERS[i - 1], name);
  });

  // 一覧の手前に置くのは、お客様がいつ送ったかと、荷物がいまどこか
  headers = boardMoveShippingColumnsFront_(sheet, headers);

  boardRemoveDuplicateCaseColumns_(sheet);

  // 列を足し引きしたので、BOARD_COL を実際の並びに引き直す。
  // これを忘れると、以降の処理がすべて1列ずれた場所を読み書きする
  boardSyncColumns_(sheet);

  // 引き直したあとに中身を書き換える。順番を逆にすると別の列を潰す
  // 署名日はお客様のもの。顧客タブへ移してから案件ボードの列を消す
  headers = boardMoveSignedAtToCustomers_(ss, sheet, headers);

  boardRenameStatuses_(sheet);

  // 顧客タブに受け皿ができてから移す
  boardMigrateCustomers_(ss);
  boardMoveFirstPlanToCustomers_(ss);
  boardSyncColumns_(sheet);
}

/**
 * 登録手数料の請求書の控えを、顧客タブへ移す。
 *
 * 登録手数料はお客様に一度きりで、案件ごとに変わるものではない。
 * **写し終えたことを確かめてから消す。** 移せない案件が1件でもあれば列を残す。
 */
function boardMoveRegistrationInvoice_(ss, sheet, headers) {
  const idCol = headers.indexOf('Square請求書ID') + 1;
  const sentCol = headers.indexOf('請求書送付日') + 1;
  if (!idCol && !sentCol) return headers;

  boardMigrateCustomers_(ss);          // 受け皿を先に作る
  const customers = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  const caseIdCol = headers.indexOf('顧客ID') + 1;
  if (!customers || !caseIdCol) {
    boardLog_('移行', '登録請求書の控えを移せませんでした（顧客タブか顧客IDが見つかりません）');
    return headers;
  }

  let moved = 0;
  const failed = [];
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues()
      .forEach(function (row) {
        const id = idCol ? String(row[idCol - 1] || '').trim() : '';
        const sent = sentCol ? row[sentCol - 1] : '';
        if (!id && !sent) return;

        const customerId = String(row[caseIdCol - 1] || '').trim();
        const found = boardFindCustomerRow_(ss, customerId);
        if (!found) { failed.push(customerId || '（顧客IDなし）'); return; }

        const idCell = customers.getRange(found.row, BOARD_CUSTOMER_COL.regInvoiceId);
        const sentCell = customers.getRange(found.row, BOARD_CUSTOMER_COL.regInvoiceSent);
        if (id && !String(idCell.getValue() || '').trim()) idCell.setValue(id);
        if (sent && !sentCell.getValue()) sentCell.setValue(sent);
        moved++;
      });
  }

  if (failed.length > 0) {
    boardLog_('移行', '登録請求書の控えを移せない案件があるため、列を残しました（' +
      failed.join('、') + '）');
    return headers;
  }

  // 右から消す。左から消すと、2本目の位置がずれる
  [idCol, sentCol].filter(function (c) { return c; }).sort(function (a, b) { return b - a; })
    .forEach(function (col) { sheet.deleteColumn(col); });
  boardLog_('移行', '登録請求書の控えを顧客タブへ移しました（' + moved + '件）。案件ボードの2列を削除しました');

  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
}

/**
 * 登録請求書の控えを、お客様ごとに読み書きする。
 * **案件行から引くときは、必ず顧客IDを経由する。**
 */
function boardRegistrationInvoice_(ss, customerId) {
  const found = boardFindCustomerRow_(ss, String(customerId || '').trim());
  if (!found) return { row: 0, id: '', sentAt: '' };
  return {
    row: found.row,
    id: String(found.values[BOARD_CUSTOMER_COL.regInvoiceId - 1] || '').trim(),
    sentAt: found.values[BOARD_CUSTOMER_COL.regInvoiceSent - 1] || ''
  };
}

function boardSetRegistrationInvoice_(ss, customerId, invoiceId) {
  const found = boardFindCustomerRow_(ss, String(customerId || '').trim());
  if (!found) return false;
  ss.getSheetByName(BOARD_SHEET_CUSTOMERS)
    .getRange(found.row, BOARD_CUSTOMER_COL.regInvoiceId).setValue(invoiceId);
  return true;
}

function boardStampRegistrationSent_(ss, customerId) {
  const found = boardFindCustomerRow_(ss, String(customerId || '').trim());
  if (!found) return false;
  ss.getSheetByName(BOARD_SHEET_CUSTOMERS)
    .getRange(found.row, BOARD_CUSTOMER_COL.regInvoiceSent).setValue(new Date());
  return true;
}

/**
 * 案件ボードの「署名・支払確認日」を顧客タブへ移し、列を消す。
 *
 * 契約は一度きりのお客様の情報で、依頼ごとに持つものではない。
 * 案件ボードには**依頼ごとに変わるものだけ**を置く。
 */
/**
 * 同じ見出しが二重に増えた列と、見出しの無い列を取り除く。
 *
 * 移行が同時に走ったせいで、単価調整・固定調整・請求見込みが何本も足された。
 * **中身が入っている列は、絶対に消さない。** 消せるのは、
 * 　・同じ見出しが左側にすでにある列
 * 　・見出しが空の列
 * のうち、2行目から下がすべて空のものだけ。
 * 一度に何本も消える計算になったときは、判定のほうが壊れているとみなして中止する。
 */
function boardRemoveDuplicateCaseColumns_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return 0;

  const headers = sheet.getRange(1, 1, 1, last).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
  const rows = Math.max(sheet.getLastRow() - 1, 0);

  const seen = {};
  const doomed = [];
  headers.forEach(function (name, i) {
    const col = i + 1;
    if (name && !seen[name]) { seen[name] = true; return; }   // 最初の1本は残す
    if (name && BOARD_COL_KEY_BY_HEADER[name] === undefined) return;   // 見覚えのない名前は触らない
    if (rows > 0) {
      const range = sheet.getRange(2, col, rows, 1);
      const filled = range.getValues().some(function (r) { return String(r[0] || '').trim(); });
      const hasFormula = range.getFormulas().some(function (r) { return String(r[0] || '').trim(); });
      if (filled || hasFormula) return;   // 中身があるものは消さない
    }
    doomed.push({ col: col, name: name || '（見出しなし）' });
  });

  if (doomed.length === 0) return 0;
  if (doomed.length > 10) {
    boardLog_('移行', '消える列が ' + doomed.length + ' 本と多すぎるため、中止しました。列の構成を確認してください');
    return 0;
  }

  doomed.slice().reverse().forEach(function (item) { sheet.deleteColumn(item.col); });
  boardLog_('移行', '重複して増えた空の列を ' + doomed.length + ' 本削除しました（' +
    doomed.map(function (d) { return d.name; }).join('、') + '）');
  return doomed.length;
}

function boardMoveSignedAtToCustomers_(ss, sheet, headers) {
  const col = headers.indexOf('署名・支払確認日') + 1;
  if (!col) return headers;

  const idCol = headers.indexOf('顧客ID') + 1;
  const customers = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  let moved = 0;

  if (idCol && customers && sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues()
      .forEach(function (row) {
        const value = row[col - 1];
        if (!value) return;
        const found = boardFindCustomerRow_(ss, String(row[idCol - 1] || '').trim());
        if (!found) return;
        const cell = customers.getRange(found.row, BOARD_CUSTOMER_COL.signedAt);
        if (cell.getValue()) return;   // 既に入っていれば触らない
        cell.setValue(value);
        moved++;
      });
  }

  sheet.deleteColumn(col);
  boardLog_('移行', '署名・支払確認日を顧客タブへ移しました（' + moved + '件）');
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
}

/** いまシートに並んでいる見出し。 */
function boardHeadersOf_(sheet) {
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
}

/**
 * 依頼日の列をやめ、発送完了日と追跡番号をお客様の右へ移す。
 *
 * 一覧で真っ先に知りたいのは、**お客様がいつ送ったか**（数量割引の月を決める日）と、
 * **荷物がいまどこか**。依頼日はどちらにも使っておらず、場所を取るだけだった。
 * **消す前に中身をログへ控える。** 戻したくなったときの手がかりにする。
 */
function boardMoveShippingColumnsFront_(sheet, headers) {
  const ordered = headers.indexOf('依頼日') + 1;
  if (ordered) boardLogOrderedDates_(sheet, headers.indexOf('案件ID') + 1, ordered);

  headers = boardMoveColumnAfter_(sheet, headers, '発送完了日', 'お客様');
  headers = boardMoveColumnAfter_(sheet, headers, '追跡番号', '発送完了日');

  const doomed = headers.indexOf('依頼日') + 1;
  if (doomed) {
    sheet.deleteColumn(doomed);
    boardLog_('移行', '案件ボードの 依頼日 列を削除しました');
    headers = boardHeadersOf_(sheet);
  }
  return headers;
}

/** 消す前の依頼日を、案件IDと一緒に記録へ残す。 */
function boardLogOrderedDates_(sheet, idCol, col) {
  if (!idCol || !col || sheet.getLastRow() < 2) return;
  const rows = sheet.getLastRow() - 1;
  const ids = sheet.getRange(2, idCol, rows, 1).getValues();
  const list = sheet.getRange(2, col, rows, 1).getValues()
    .map(function (row, i) {
      const id = String(ids[i][0] || '').trim();
      const at = boardFormatDate_(row[0]);
      return id && at ? id + '=' + at : '';
    })
    .filter(function (v) { return v; });
  if (list.length > 0) boardLog_('移行', '削除する依頼日を控えます: ' + list.join('／'));
}

/**
 * すでにある列を、別の列の右隣へ動かす。中身も書式も一緒に動く。
 *
 * **行き先は「動かす前の並び」での位置。** 動かしたあとの位置で指定すると
 * 狙いより1つずれる。moveColumns はそういう決まりになっている。
 */
function boardMoveColumnAfter_(sheet, headers, name, after) {
  const from = headers.indexOf(name) + 1;
  const anchor = headers.indexOf(after) + 1;
  if (!from || !anchor || from === anchor + 1) return headers;
  sheet.moveColumns(sheet.getRange(1, from, sheet.getMaxRows(), 1), anchor + 1);
  boardLog_('移行', name + ' 列を ' + after + ' の右へ移しました');
  return boardHeadersOf_(sheet);
}

/** 見出しの名前を変える。変更後の見出し配列を返す。 */
function boardRenameColumn_(sheet, headers, from, to) {
  const index = headers.indexOf(from);
  if (index < 0 || headers.indexOf(to) >= 0) return headers;
  sheet.getRange(1, index + 1).setValue(to);
  boardLog_('移行', from + ' を ' + to + ' に変更しました');
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
}

/** after 列の直後に name 列が無ければ挿入する。挿入後の見出し配列を返す。 */
function boardInsertColumnAfter_(sheet, headers, after, name) {
  // **渡された控えではなく、いまのシートを見てから足す。**
  // 控えが古いと、すでにある列をもう一本足してしまう
  headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
  if (headers.indexOf(name) >= 0) return headers;
  const index = headers.indexOf(after);
  if (index < 0) return headers;
  sheet.insertColumnAfter(index + 1);
  // 挿入した列は左隣の書式と入力規則を引き継ぐため、規則だけ外す
  sheet.getRange(1, index + 2, sheet.getMaxRows(), 1).setDataValidation(null);
  sheet.getRange(1, index + 2).setValue(name);
  boardLog_('移行', name + ' 列を追加しました');
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
}

/**
 * 旧形式（9列）のメール履歴を現在の12列レイアウトへ並べ直す。
 *
 * 旧: 日時 / 顧客ID / 差出人 / 件名 / 種別 / 要約 / AI返信案 / 状態 / GmailスレッドID
 * 新: 日時 / 顧客ID / 差出人 / 件名 / 要約 / AI初回案 / 修正指示ログ / 最終文面 /
 *     状態 / GmailスレッドID / 返信日時 / 対応種別
 *
 * 旧形式の行は「状態」の位置にスレッドIDが入り、「GmailスレッドID」が空になるため、
 * その形を手がかりに判定する。
 */
function boardMigrateMails_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_MAILS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const width = Math.max(sheet.getLastColumn(), BOARD_MAIL_HEADERS.length);
  const range = sheet.getRange(2, 1, sheet.getLastRow() - 1, width);
  const rows = range.getValues();
  let fixed = 0;

  const next = rows.map(function (row) {
    const atStatus = String(row[8] || '').trim();
    const atThread = String(row[9] || '').trim();
    if (atThread || !/^[0-9a-f]{10,24}$/i.test(atStatus)) return row;

    const moved = new Array(width).fill('');
    moved[0] = row[0];
    moved[1] = row[1];
    moved[2] = row[2];
    moved[3] = row[3];
    moved[4] = row[5];          // 要約
    moved[5] = row[6];          // AI初回案
    moved[7] = row[6];          // 最終文面（作り直すまでは同じ内容）
    moved[8] = MAIL_STATUS_PENDING;
    moved[9] = atStatus;        // GmailスレッドID
    fixed++;
    return moved;
  });

  if (fixed > 0) {
    range.setValues(next);
    boardLog_('移行', 'メール履歴 ' + fixed + ' 件を新しい列構成に並べ直しました');
  }
  return fixed;
}

/** 顧客タブに Square顧客ID 列が無ければ追加する。 */
/**
 * 顧客タブに足りない列を補う。
 *
 * **タブをまっさらにしない。** 以前は全部の値を読んで書き戻す方式だったため、
 * 移行のたびに列幅・条件付き書式・セルのメモが消えていた。
 * 足りない列を、見出しの名前を頼りに挿し込むだけにする。
 */
/**
 * 案件ボードにあった「初回ご依頼予定数・予定日」を顧客タブへ移す。
 *
 * これはお客様の見立てであって、依頼ごとの値ではない。
 * 依頼が増えるたびに同じ値が並ぶのは無駄なので、お客様のほうで1つ持つ。
 * **値を移してから列を消す。** 先に消すと元に戻せない。
 */
function boardMoveFirstPlanToCustomers_(ss) {
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  const customers = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  if (!cases || !customers || cases.getLastRow() < 2) return 0;

  const headers = cases.getRange(1, 1, 1, cases.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
  const qtyCol = headers.indexOf('初回ご依頼予定数') + 1;
  const dateCol = headers.indexOf('初回ご依頼予定日') + 1;
  if (!qtyCol && !dateCol) return 0;

  const idCol = headers.indexOf('顧客ID') + 1;
  if (!idCol) return 0;

  const rows = cases.getRange(2, 1, cases.getLastRow() - 1, cases.getLastColumn()).getValues();
  let moved = 0;

  rows.forEach(function (row) {
    const customerId = String(row[idCol - 1] || '').trim();
    if (!customerId) return;
    const found = boardFindCustomerRow_(ss, customerId);
    if (!found) return;

    [[qtyCol, 'firstQty'], [dateCol, 'firstDate']].forEach(function (pair) {
      if (!pair[0]) return;
      const value = row[pair[0] - 1];
      if (value === '' || value === null) return;
      const cell = customers.getRange(found.row, BOARD_CUSTOMER_COL[pair[1]]);
      if (String(cell.getValue() || '').trim()) return;   // 既に入っていれば触らない
      cell.setValue(value);
      moved++;
    });
  });

  // 値を移し終えてから消す
  [dateCol, qtyCol].sort(function (a, b) { return b - a; }).forEach(function (col) {
    if (col) cases.deleteColumn(col);
  });
  boardLog_('移行', '初回ご依頼予定数・予定日を顧客タブへ移しました（' + moved + '件）');
  return moved;
}

/**
 * 案件をお客様ごとにまとめ、古い依頼を折りたたむ。
 *
 * **並びはスクリプトが決める。** 手で並べ替えても次のセットアップで戻る。
 * 各お客様の中は新しい依頼が上。折りたたむと最新の1件だけが見える。
 */
/**
 * 返送履歴にあるのに、案件ボードから消えてしまった過去のご依頼を復元する。
 *
 * 行を使い回していたころ、次のご依頼が同じ行に上書きされ、前の依頼が消えた。
 * 返送履歴には**返送した時点の依頼内容・点数・単価・納期が凍結**されているので、
 * そこから戻せる。戻した行に元の案件IDを渡し、いまの行を枝番へずらす。
 *
 * 判断のしかたは単純で、**返送履歴に記録があるのに、その案件の行が
 * 返送済になっていなければ、上書きされている。** 一度戻せば次からは何もしない。
 */
function boardRestorePastRequests_(ss) {
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  const ships = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (!cases || !ships || cases.getLastRow() < 2 || ships.getLastRow() < 2) return 0;

  const shipRows = ships.getRange(2, 1, ships.getLastRow() - 1, BOARD_SHIPMENT_HEADERS.length).getValues();
  let restored = 0;

  shipRows.forEach(function (ship) {
    const caseId = String(ship[BOARD_SHIPMENT_COL.caseId - 1] || '').trim();
    if (!caseId) return;

    const hit = boardFindCaseById_(cases, caseId);
    if (!hit) {
      // **勝手に作り直さない。** 手で消された行かもしれない。
      // 削除はご承認いただくものなので、気づけるように知らせるだけにする
      boardLog_('整理', caseId + ' は返送履歴に記録がありますが、案件ボードに行がありません' +
        '（請求はできています。行が必要であればお知らせください）');
      return;
    }
    // その行がまだ返送済なら、上書きされていない
    if (String(hit.values[BOARD_COL.status - 1] || '').trim() === BOARD_STATUS_DONE) return;

    const customerId = String(hit.values[BOARD_COL.customerId - 1] || '').trim();
    if (!customerId) return;

    // いまの行を枝番へずらし、元の番号を過去の依頼に返す
    const moved = boardNextCaseId_(cases, customerId);
    cases.getRange(hit.row, BOARD_COL.caseId).setValue(moved);

    const due = boardSplitDueRange_(ship[BOARD_SHIPMENT_COL.due - 1]);
    const created = boardAppendCase_(ss, {
      customerId: customerId,
      caseId: caseId,
      status: BOARD_STATUS_DONE,

      values: {
        customer: ship[BOARD_SHIPMENT_COL.customer - 1],
        // 返送履歴に残っているのは、実際に返送した点数。ご申告の数は分からない
        shippedQty: ship[BOARD_SHIPMENT_COL.qty - 1],
        unitPrice: ship[BOARD_SHIPMENT_COL.unitPrice - 1],
        detail: ship[BOARD_SHIPMENT_COL.detail - 1],
        shippedAt: ship[BOARD_SHIPMENT_COL.startDate - 1],
        dueFrom: due.from,
        dueTo: due.to,
        lastContact: ship[BOARD_SHIPMENT_COL.date - 1],
        memo: '返送履歴から復元した過去のご依頼です。'
      }
    });
    if (!created) return;
    restored++;
    boardLog_('移行', caseId + ' の過去のご依頼を復元し、いまの依頼を ' + moved + ' にしました');
  });

  return restored;
}

/** そのお客様の契約書署名日。案件ボードには持たず、顧客タブだけが持つ。 */
function boardCustomerSignedAt_(ss, customerId) {
  const found = boardFindCustomerRow_(ss, String(customerId || '').trim());
  return found ? found.values[BOARD_CUSTOMER_COL.signedAt - 1] : '';
}

/** そのお客様の、いちばん新しい依頼より前の行から、最新メールの欄を空にする。 */
function boardClearOldMailCells_(sheet, customerId, keepRow) {
  if (sheet.getLastRow() < 2) return 0;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  let cleared = 0;

  rows.forEach(function (row, i) {
    if (i + 2 === keepRow) return;
    if (String(row[BOARD_COL.customerId - 1] || '').trim() !== String(customerId).trim()) return;
    [BOARD_COL.lastInbound, BOARD_COL.lastOutbound].forEach(function (col) {
      if (!String(row[col - 1] || '').trim()) return;
      sheet.getRange(i + 2, col).clearContent();
      cleared++;
    });
  });
  return cleared;
}

/**
 * 見送りの案件を、案件ボードから「片づけた案件」へ移す。
 *
 * **消さずに移す。** 行を消すと、3つのことが起きる。
 * 　① 取り込み済みの判断は「元回答行」だけを見ているので、次の取り込みで復活する
 * 　② 案件IDは「いまある最大＋1」で振るので、番号が使い回される
 * 　③ 顧客タブは残るので、そのアドレスを新着メールが拾い続ける
 * 移しておけば、取り込みも採番もアーカイブを一緒に見るため、どれも起きない。
 * **返送の記録がある案件には触らない。** 請求の根拠を動かさないため。
 */
function boardArchiveClosedCases() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  boardUseCurrentColumns_();

  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!cases || cases.getLastRow() < 2) {
    ui.alert('片づける案件はありませんでした。');
    return;
  }

  const busy = boardCaseIdsInRecords_(ss);
  const values = cases.getRange(2, 1, cases.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();

  const targets = [];
  const kept = [];
  values.forEach(function (row, i) {
    const caseId = String(row[BOARD_COL.caseId - 1] || '').trim();
    if (!caseId) return;
    if (String(row[BOARD_COL.status - 1] || '').trim() !== BOARD_STATUS_CLOSED) return;
    if (busy[caseId]) { kept.push(caseId); return; }
    targets.push({ row: i + 2, caseId: caseId, values: row });
  });

  if (targets.length === 0) {
    ui.alert('片づけられる見送りの案件はありませんでした。' +
      (kept.length ? String.fromCharCode(10) + String.fromCharCode(10) +
        '返送や請求の記録がある案件は動かしません: ' + kept.join('、') : ''));
    return;
  }

  const answer = ui.alert('見送りの案件を片づけます',
    '次の ' + targets.length + ' 件を「' + BOARD_SHEET_ARCHIVE_CASES + '」タブへ移します。' +
    String.fromCharCode(10) + '削除ではないので、あとから見返せます。' +
    String.fromCharCode(10) + String.fromCharCode(10) +
    targets.map(function (t) {
      return '　' + t.caseId + '　' + String(t.values[BOARD_COL.customer - 1] || '');
    }).join(String.fromCharCode(10)) +
    (kept.length ? String.fromCharCode(10) + String.fromCharCode(10) +
      '※ 返送や請求の記録があるため動かさない案件: ' + kept.join('、') : '') +
    String.fromCharCode(10) + String.fromCharCode(10) + '進めてよろしいですか？',
    ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return;

  // **見出しは、シートの実際の並びから取る。** 行はこのあと案件ボードの
  // 並びのまま写す。並びの表（BOARD_CASE_HEADERS）を見出しにすると、
  // 名前と中身が食い違う。実際、ステータスの欄にお客様名が並んでいた
  const archive = boardEnsureArchiveSheet_(ss, BOARD_SHEET_ARCHIVE_CASES, boardHeadersOf_(cases));
  const stamp = new Date();
  targets.forEach(function (t) {
    // 数式のままでは移した先で壊れる。見えている値をそのまま写す
    archive.appendRow(t.values.concat([stamp]));
  });
  // **下から消す。** 上から消すと、次の行番号がずれる
  targets.slice().sort(function (a, b) { return b.row - a.row; })
    .forEach(function (t) { cases.deleteRow(t.row); });

  boardLog_('片づけ', '見送りの案件を ' + BOARD_SHEET_ARCHIVE_CASES + ' へ移しました: ' +
    targets.map(function (t) { return t.caseId; }).join('、'));

  boardArchiveIdleCustomers_(ss, ui);
  boardApplyCaseFormatting_(cases);
  ui.alert('片づけました', targets.length + ' 件を「' + BOARD_SHEET_ARCHIVE_CASES +
    '」タブへ移しました。', ui.ButtonSet.OK);
}

/**
 * 案件が1件も残らなかったお客様を、続けて片づけるか尋ねる。
 *
 * 新着メールの読み取りは顧客タブのアドレスだけを見る。動作確認に使った
 * 自分のアドレスが残っていると、関係のないメールを拾い続ける。
 * **返送や請求の記録があるお客様には触らない。**
 */
function boardArchiveIdleCustomers_(ss, ui) {
  const customers = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!customers || customers.getLastRow() < 2) return 0;

  const alive = {};
  if (cases && cases.getLastRow() > 1) {
    cases.getRange(2, BOARD_COL.customerId, cases.getLastRow() - 1, 1).getValues()
      .forEach(function (row) {
        const id = String(row[0] || '').trim();
        if (id) alive[id] = true;
      });
  }
  const busy = boardCustomerIdsInRecords_(ss);

  const rows = customers.getRange(2, 1, customers.getLastRow() - 1, BOARD_CUSTOMER_HEADERS.length).getValues();
  const targets = [];
  rows.forEach(function (row, i) {
    const id = String(row[BOARD_CUSTOMER_COL.id - 1] || '').trim();
    if (!id || alive[id] || busy[id]) return;
    targets.push({ row: i + 2, id: id, values: row });
  });
  if (targets.length === 0) return 0;

  const answer = ui.alert('案件が残らなかったお客様も片づけますか？',
    '次の ' + targets.length + ' 名は、案件も返送も請求の記録もなくなりました。' +
    String.fromCharCode(10) + '「' + BOARD_SHEET_ARCHIVE_CUSTOMERS + '」タブへ移すと、' +
    '新着メールの読み取りの対象から外れます。' +
    String.fromCharCode(10) + '依頼フォームのURLも開けなくなります。' +
    String.fromCharCode(10) + String.fromCharCode(10) +
    targets.map(function (t) {
      return '　' + t.id + '　' + String(t.values[BOARD_CUSTOMER_COL.company - 1] || '') +
        '　' + String(t.values[BOARD_CUSTOMER_COL.email - 1] || '');
    }).join(String.fromCharCode(10)),
    ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return 0;

  // 案件と同じ理由で、見出しは顧客タブの実際の並びから取る
  const archive = boardEnsureArchiveSheet_(ss, BOARD_SHEET_ARCHIVE_CUSTOMERS,
    boardHeadersOf_(customers));
  const stamp = new Date();
  targets.forEach(function (t) { archive.appendRow(t.values.concat([stamp])); });
  targets.slice().sort(function (a, b) { return b.row - a.row; })
    .forEach(function (t) { customers.deleteRow(t.row); });

  boardLog_('片づけ', 'お客様を ' + BOARD_SHEET_ARCHIVE_CUSTOMERS + ' へ移しました: ' +
    targets.map(function (t) { return t.id; }).join('、'));
  return targets.length;
}

/** 返送履歴・請求書に名前の出ている案件ID。**動かしてはいけない目印。** */
function boardCaseIdsInRecords_(ss) {
  const out = {};
  const ships = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (ships && ships.getLastRow() > 1) {
    ships.getRange(2, BOARD_SHIPMENT_COL.caseId, ships.getLastRow() - 1, 1).getValues()
      .forEach(function (row) {
        const id = String(row[0] || '').trim();
        if (id) out[id] = true;
      });
  }
  const invoices = ss.getSheetByName(BOARD_SHEET_INVOICES);
  if (invoices && invoices.getLastRow() > 1) {
    invoices.getRange(2, BOARD_INVOICE_COL.targets, invoices.getLastRow() - 1, 1).getValues()
      .forEach(function (row) {
        String(row[0] || '').split(/[^A-Za-z0-9-]+/).forEach(function (id) {
          if (id) out[id] = true;
        });
      });
  }
  return out;
}

/** 返送履歴・請求書に名前の出ているお客様。 */
function boardCustomerIdsInRecords_(ss) {
  const out = {};
  [[BOARD_SHEET_SHIPMENTS, BOARD_SHIPMENT_COL.customerId],
   [BOARD_SHEET_INVOICES, BOARD_INVOICE_COL.customerId]].forEach(function (pair) {
    const sheet = ss.getSheetByName(pair[0]);
    if (!sheet || sheet.getLastRow() < 2) return;
    sheet.getRange(2, pair[1], sheet.getLastRow() - 1, 1).getValues().forEach(function (row) {
      const id = String(row[0] || '').trim();
      if (id) out[id] = true;
    });
  });
  return out;
}

/** 片づけ先のタブ。無ければ作る。見出しは移す前のものと同じ並び＋片づけた日。 */
function boardEnsureArchiveSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.hideSheet();   // ふだんは見えなくてよい。必要なときだけ表示する
  }
  const want = headers.concat([BOARD_ARCHIVE_STAMP]);
  const now = sheet.getLastColumn() > 0
    ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map(function (h) { return String(h || '').trim(); })
    : [];
  if (now.join('\t') !== want.join('\t')) {
    if (sheet.getLastRow() <= 1) {
      sheet.getRange(1, 1, 1, want.length).setValues([want]);
      sheet.setFrozenRows(1);
    } else if (boardSameNames_(now, want)) {
      // **名前は同じで順番だけ違う。** 中身は移してきた並びのままなので、
      // 見出しだけを付け替えれば名前と中身が合う。行には触らない
      sheet.getRange(1, 1, 1, want.length).setValues([want]);
      sheet.setFrozenRows(1);
      boardLog_('片づけ', name + ' の見出しを、シートの実際の並びに直しました');
    } else {
      // **中身があって名前も違うときは、書き換えない。**
      // 書き換えると、名前と中身が総取り替えになる
      boardLog_('片づけ', name + ' の見出しが想定と違うため、そのままにしました');
    }
  }
  return sheet;
}

/**
 * 片づけ先タブの見出しを、いまのシートの並びに合わせ直す。
 *
 * 片づけた行は案件ボード（顧客タブ）の並びのまま写しているのに、
 * 見出しだけは並びの表から書いていた。名前と中身が1列ずつずれて見え、
 * 「ステータス」の下にお客様名が並んでいた。中身は触らず、名前だけ直す。
 */
function boardRepairArchiveHeaders_(ss) {
  [
    [BOARD_SHEET_ARCHIVE_CASES, BOARD_SHEET_CASES],
    [BOARD_SHEET_ARCHIVE_CUSTOMERS, BOARD_SHEET_CUSTOMERS]
  ].forEach(function (pair) {
    if (!ss.getSheetByName(pair[0])) return;   // まだ片づけていなければ何もしない
    const from = ss.getSheetByName(pair[1]);
    if (!from || from.getLastColumn() < 1) return;
    boardEnsureArchiveSheet_(ss, pair[0], boardHeadersOf_(from));
  });
}

/** 中身は同じ見出しの集まりで、順番だけが違うか。 */
function boardSameNames_(a, b) {
  if (a.length !== b.length) return false;
  const sortedA = a.slice().sort();
  const sortedB = b.slice().sort();
  return sortedA.join('\t') === sortedB.join('\t');
}

/** 片づけた案件の行。取り込み済みの判断と、案件IDの採番に使う。 */
function boardArchivedCaseRows_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_ARCHIVE_CASES);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
}

/**
 * 列がずれたまま書き込まれた行を、並べ直す。
 *
 * 見出しがそろわないまま処理が進むと、**並びの表のとおりの順番**で
 * 値が書かれてしまう。シートの実際の並びと違うので、中身が総取り替えになる。
 * 見分け方は「お客様の欄にステータスの値が入っている」こと。
 * お客様のお名前がステータスと一致することはないので、これで確かめられる。
 */
function boardRepairScrambledRows_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  // **先に入力規則を外す。** 列がずれていたときに、ステータスの選択肢が
  // お客様の列へ付いてしまっている。正しい値を書き戻そうとしても弾かれる。
  // 書式を整えるところで、正しい列に付け直される
  sheet.getRange(2, 1, Math.max(sheet.getMaxRows() - 1, 1), sheet.getMaxColumns())
    .setDataValidation(null);

  const width = BOARD_CASE_HEADERS.length;
  const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues();
  const fixed = [];

  values.forEach(function (row, i) {
    const caseId = String(row[BOARD_COL.caseId - 1] || '').trim();
    if (!caseId) return;
    // お客様の欄にステータスの値が入っている行だけが対象
    if (BOARD_STATUSES.indexOf(String(row[BOARD_COL.customer - 1] || '').trim()) < 0) return;

    // いまの値は「並びの表の順番」で入っている。実際の列へ入れ直す
    const next = new Array(width).fill('');
    BOARD_CASE_HEADERS.forEach(function (name, n) {
      const to = BOARD_COL[BOARD_COL_KEY_BY_HEADER[name]];
      if (to) next[to - 1] = row[n];
    });

    sheet.getRange(i + 2, 1, 1, width).setValues([next]);
    boardSetTodoFormula_(sheet, i + 2);
    boardSetOwnerFormula_(sheet, i + 2);
    boardSetEstimateFormula_(sheet, i + 2);
    fixed.push(caseId);
  });

  // お客様の登録状況が発送完了日の欄に紛れ込んでいたら取り除く
  const stray = [BOARD_REG_UNKNOWN, BOARD_REG_SHORT, BOARD_REG_OK, BOARD_REG_SIGNED];
  let cleared = 0;
  sheet.getRange(2, BOARD_COL.shippedAt, sheet.getLastRow() - 1, 1).getValues()
    .forEach(function (row, i) {
      if (stray.indexOf(String(row[0] || '').trim()) < 0) return;
      sheet.getRange(i + 2, BOARD_COL.shippedAt).clearContent();
      cleared++;
    });

  if (fixed.length > 0) {
    boardLog_('修復', '列がずれていた案件を並べ直しました: ' + fixed.join('、'));
  }
  if (cleared > 0) {
    boardLog_('修復', '発送完了日に紛れ込んでいたお客様の登録状況を ' + cleared + ' 件消しました');
  }
  return fixed.length;
}

/** 本文の何分のものかを見分けるときの、許す幅（分）。 */
const BOARD_MAIL_STAMP_SLACK = 3;

/**
 * よそのお客様のメール本文が残っている案件から、その本文を消す。
 *
 * 最新の受信・送信メールは顧客IDで引いて書き込むが、**見つからないときは
 * 前の値をそのまま残す**作りだった。お客様を付け替えた案件に、前のお客様の
 * やりとりと依頼フォームのURLが残ってしまう。実際 A013（松下様）に、
 * 別のお客様の本文とURLが載っていた。
 *
 * 本文の1行目の日時が、そのお客様のメール履歴のどれとも合わなければ消す。
 * **消しても失われない。** 本当にやりとりがあれば、次の自動確認で
 * Gmailから同じ本文が書き戻される。
 */
function boardClearForeignMailCells_(ss) {
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!cases || cases.getLastRow() < 2) return 0;

  const known = {};
  const mails = ss.getSheetByName(BOARD_SHEET_MAILS);
  if (mails && mails.getLastRow() > 1) {
    mails.getRange(2, 1, mails.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues()
      .forEach(function (row) {
        const id = String(row[BOARD_MAIL_COL.customerId - 1] || '').trim();
        const at = boardTimeOf_(row[BOARD_MAIL_COL.date - 1]);
        if (!id || !at) return;
        if (!known[id]) known[id] = [];
        known[id].push(Math.round(at / 60000));
      });
  }

  const rows = cases.getRange(2, 1, cases.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  const cleared = [];

  rows.forEach(function (row, i) {
    const caseId = String(row[BOARD_COL.caseId - 1] || '').trim();
    if (!caseId) return;
    const id = String(row[BOARD_COL.customerId - 1] || '').trim();

    [['最新の受信メール', BOARD_COL.lastInbound], ['最新の送信メール', BOARD_COL.lastOutbound]]
      .forEach(function (pair) {
        const text = String(row[pair[1] - 1] || '').trim();
        if (!text) return;
        const at = mailStampTime_(text);
        if (!at) return;   // 日時が読めない書き方には触らない
        const minute = Math.round(at / 60000);
        const mine = (known[id] || []).some(function (m) {
          return Math.abs(m - minute) <= BOARD_MAIL_STAMP_SLACK;
        });
        if (mine) return;
        cases.getRange(i + 2, pair[1]).clearContent();
        cleared.push(caseId + '（' + pair[0] + '）');
      });
  });

  if (cleared.length > 0) {
    boardLog_('修正', 'よそのお客様のメール本文を消しました: ' + cleared.join('、'));
  }
  return cleared.length;
}

/**
 * 問い合わせ窓口から届いた方の屋号を、一度だけ補う。
 *
 * **問い合わせ窓口には会社名の入力欄が無い。** お名前と本文しか届かないので、
 * 顧客タブの会社名・屋号が空のまま残る。本文に書かれていた屋号を読み取って
 * 入れておく。空のときだけ書き、手で直した名前は上書きしない。
 */
const BOARD_COMPANY_BACKFILL = [
  ['tm19740103@gmail.com', '古着専門店アグリ']
];

function boardFillMissingCompanyOnce_(ss) {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('CUSTOMER_COMPANY_BACKFILL')) return 0;

  const sheet = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const filled = [];
  BOARD_COMPANY_BACKFILL.forEach(function (pair) {
    const row = boardFindCustomerRowByEmail_(sheet, pair[0]);
    if (!row) return;
    const cell = sheet.getRange(row, BOARD_CUSTOMER_COL.company);
    if (String(cell.getValue() || '').trim()) return;   // 手で入っていれば触らない
    cell.setValue(pair[1]);
    filled.push(pair[1]);
  });

  props.setProperty('CUSTOMER_COMPANY_BACKFILL', '1');
  if (filled.length > 0) {
    boardLog_('修正', 'お問い合わせ本文にあった屋号を顧客タブへ入れました: ' + filled.join('、'));
  }
  return filled.length;
}

/**
 * 同じ顧客IDを名乗っている行を見つけ、あとから来たお客様に新しい番号を振る。
 *
 * **同じ番号は、別のお客様を一人に見せてしまう。** 顧客の検索は上の行から
 * 一致を探すので、返信の宛先も依頼フォームのURLも先にいた方のものになる。
 * 月の点数も合算され、数量割引と請求まで狂う。
 * 実際、松下様が既にあるC004を名乗り、別のお客様の下に並んでいた。
 *
 * **先にいた行は動かさない。** そちらには返送や請求の記録がぶら下がっている。
 * **見分けがつかないときは何もしない。** 取り違えるくらいなら残して知らせる。
 */
function boardRepairDuplicateCustomers_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CUSTOMER_HEADERS.length).getValues();
  const seen = {};
  const dups = [];
  rows.forEach(function (row, i) {
    const id = String(row[BOARD_CUSTOMER_COL.id - 1] || '').trim();
    if (!id) return;
    if (seen[id]) { dups.push({ row: i + 2, id: id, values: row }); return; }
    seen[id] = i + 2;
  });
  if (dups.length === 0) return 0;

  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  const busy = boardCaseIdsInRecords_(ss);
  const fixed = [];
  const left = [];

  dups.forEach(function (dup) {
    // 案件ボードのお客様欄は、案件を作ったときに会社名か担当者名から入れている。
    // これが、どの案件があとから来たお客様のものかを見分ける唯一の手がかり
    const label = String(dup.values[BOARD_CUSTOMER_COL.company - 1] ||
      dup.values[BOARD_CUSTOMER_COL.name - 1] || '').trim();

    const mine = [];
    let unsure = !label;
    if (!unsure && cases && cases.getLastRow() > 1) {
      cases.getRange(2, 1, cases.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues()
        .forEach(function (row, i) {
          if (String(row[BOARD_COL.customerId - 1] || '').trim() !== dup.id) return;
          if (String(row[BOARD_COL.customer - 1] || '').trim() !== label) return;
          mine.push({ row: i + 2, caseId: String(row[BOARD_COL.caseId - 1] || '').trim() });
        });
    }
    // 返送や請求の記録がある案件は動かさない。請求の根拠が追えなくなる
    if (mine.some(function (c) { return busy[c.caseId]; })) unsure = true;

    if (unsure) {
      left.push(dup.id + '（' + (label || '名前なし') + '・' + dup.row + '行目）');
      return;
    }

    const nextId = boardNextCustomerId_(sheet);
    mine.forEach(function (c) {
      // **案件IDを先に決める。** 顧客IDを書き換えたあとだと、自分自身を
      // 数えてしまい「その番号の枝番」になる
      const nextCase = boardNextCaseId_(cases, nextId);
      cases.getRange(c.row, BOARD_COL.caseId).setValue(nextCase);
      cases.getRange(c.row, BOARD_COL.customerId).setValue(nextId);
      // **お客様が変われば、お客様から来た本文も別人のもの。**
      // 消さないと、よそのお客様のやりとりと依頼フォームのURLが残る
      [BOARD_COL.lastInbound, BOARD_COL.lastOutbound, BOARD_COL.unreplied]
        .forEach(function (col) { cases.getRange(c.row, col).clearContent(); });
      boardSetTodoFormula_(cases, c.row);
      boardSetOwnerFormula_(cases, c.row);
      fixed.push('案件 ' + c.caseId + ' → ' + nextCase);
    });
    sheet.getRange(dup.row, BOARD_CUSTOMER_COL.id).setValue(nextId);
    fixed.push('お客様 ' + label + '　' + dup.id + ' → ' + nextId);
  });

  if (fixed.length > 0) {
    boardLog_('修正', '重なっていた顧客IDを振り直しました: ' + fixed.join('／'));
  }
  if (left.length > 0) {
    boardLog_('②エラー', '顧客IDが重なっていますが、どの案件のものか決められないため' +
      'そのままにしました: ' + left.join('、') + '　顧客タブで手当てをお願いします。');
  }
  return fixed.length;
}

/**
 * ご依頼より前の日付になっている発送完了日を、実際の日に直す。
 *
 * **荷物がご依頼より前に発送されることはない。** 過去メールからの読み取りで
 * 前のご依頼の日付が入ってしまうと、そのまま残る。依頼フォームから追跡番号を
 * いただいても、すでに値があるので上書きされない。
 * 実際 A011-2 は、9/16のご依頼に対して 9/10 が入ったままだった。
 *
 * 正しい日はログに残っている。**推測せず、記録のある日だけ入れ直す。**
 */
function boardRepairShippedDates_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  const received = boardShipInfoLogTimes_(ss);
  const fixed = [];
  const unknown = [];

  rows.forEach(function (row, i) {
    const caseId = String(row[BOARD_COL.caseId - 1] || '').trim();
    if (!caseId) return;

    // **日で比べる。** 発送完了日には時刻が入っていないので、同じ日に
    // いただいたご依頼でも、時刻で比べると必ず「前」になってしまう
    const asked = boardDayNumber_(orderRequestedTime_(row));
    if (!asked) return;                      // 送信の日が分からないものは触らない
    const shipped = boardDayNumber_(row[BOARD_COL.shippedAt - 1]);
    if (!shipped || shipped >= asked) return;   // 順番として正しい

    const at = received[caseId];
    if (!at) { unknown.push(caseId); return; }

    sheet.getRange(i + 2, BOARD_COL.shippedAt).setValue(new Date(at));
    fixed.push(caseId + '　' + boardFormatDate_(row[BOARD_COL.shippedAt - 1]) +
      ' → ' + boardFormatDate_(new Date(at)));
  });

  if (fixed.length > 0) {
    boardLog_('修正', 'ご依頼より前になっていた発送完了日を直しました: ' + fixed.join('／'));
  }
  if (unknown.length > 0) {
    boardLog_('修正', '発送完了日がご依頼より前ですが、正しい日の記録が無いためそのままにしました: ' +
      unknown.join('、'));
  }
  return fixed.length;
}

/** 前後を比べるための、年月日だけの数（20260918）。 */
function boardDayNumber_(value) {
  const time = boardTimeOf_(value);
  if (!time) return 0;
  return Number(Utilities.formatDate(new Date(time),
    SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), "yyyyMMdd"));
}

/** 依頼フォームで発送情報を受け付けた時刻を、案件IDごとにログから拾う。 */
function boardShipInfoLogTimes_(ss) {
  const out = {};
  const sheet = ss.getSheetByName(BOARD_SHEET_LOGS);
  if (!sheet || sheet.getLastRow() < 2) return out;

  sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues().forEach(function (row) {
    const match = String(row[2] || '').match(/^(\S+) の発送情報を受け付けました/);
    if (!match) return;
    const at = boardTimeOf_(row[0]);
    if (!at) return;
    // 同じ案件で何度か送り直されていたら、いちばん新しい記録を使う
    if (!out[match[1]] || out[match[1]] < at) out[match[1]] = at;
  });
  return out;
}

/**
 * 追跡番号はあるのに作業チーム共有が空の案件へ、共有文を作る。
 *
 * 共有文は、これまで**お客様のメールをAIが読み取ったときだけ**作っていた。
 * 依頼フォームから追跡番号をいただいた案件はずっと空のままで、
 * 実際に A005-3 と A011-2 が空で残っていた。
 *
 * **空のときしか書かない。** 手で直した共有文を消さないため。
 */
function boardBackfillTeamNotes_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  const filled = [];

  rows.forEach(function (row, i) {
    const caseId = String(row[BOARD_COL.caseId - 1] || '').trim();
    if (!caseId) return;
    if (String(row[BOARD_COL.teamNote - 1] || '').trim()) return;   // 既にあるものは触らない

    const tracking = String(row[BOARD_COL.tracking - 1] || '').trim();
    if (!tracking) return;   // 荷物を追えないものは共有しても始まらない

    // 返送まで終わった案件をいまさら共有しても、作業チームが混乱する
    const status = String(row[BOARD_COL.status - 1] || '').trim();
    if ([BOARD_STATUS_SHIPPED, BOARD_STATUS_WORKING, BOARD_STATUS_REVIEW].indexOf(status) < 0) return;

    const customer = boardFindCustomer_(ss, row[BOARD_COL.customerId - 1]);
    if (!customer) return;

    try {
      sheet.getRange(i + 2, BOARD_COL.teamNote)
        .setValue(shipBuildTeamNote_(row, customer, tracking, {}));
    } catch (err) {
      boardLog_('共有', caseId + ' の作業チーム共有を作れませんでした: ' + err.message);
      return;
    }
    filled.push(caseId);
  });

  if (filled.length > 0) {
    boardLog_('共有', '作業チーム共有を作りました: ' + filled.join('、'));
  }
  return filled.length;
}

/** 案件ボードにある案件の数。黙って減っていないかを見張るために使う。 */
function boardCountCases_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastRow() < 2) return 0;
  return sheet.getRange(2, BOARD_COL.caseId, sheet.getLastRow() - 1, 1).getValues()
    .filter(function (row) { return String(row[0] || '').trim(); }).length;
}

/**
 * そのお客様の依頼を、新しい順に並べて返す。「対応を選ぶ」の案件選びに使う。
 *
 * **見送りだけは外す。** 返送済も出す。返送のあとに続けて連絡することがあるため。
 */
function boardListCases_(ss, customerId) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  const out = [];
  if (!sheet || sheet.getLastRow() < 2 || !customerId) return out;

  sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues()
    .forEach(function (row, i) {
      if (String(row[BOARD_COL.customerId - 1] || '').trim() !== String(customerId).trim()) return;
      const caseId = String(row[BOARD_COL.caseId - 1] || '').trim();
      if (!caseId) return;
      if (String(row[BOARD_COL.status - 1] || '').trim() === BOARD_STATUS_CLOSED) return;

      const parts = boardCaseIdParts_(caseId);
      out.push({
        caseRow: i + 2,
        caseId: caseId,
        status: String(row[BOARD_COL.status - 1] || '').trim(),
        shippedAt: boardFormatDate_(row[BOARD_COL.shippedAt - 1]),
        qty: String(row[BOARD_COL.qty - 1] == null ? '' : row[BOARD_COL.qty - 1]),
        rank: parts.number * 1000 + parts.branch
      });
    });

  out.sort(function (a, b) { return b.rank - a.rank; });
  return out;
}

/** 案件IDで案件ボードの行を探す。 */
function boardFindCaseById_(sheet, caseId) {
  if (sheet.getLastRow() < 2) return null;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][BOARD_COL.caseId - 1] || '').trim() === caseId) {
      return { row: i + 2, values: rows[i] };
    }
  }
  return null;
}

/** 「2026年8月24日 〜 2026年8月28日」を2つの日付に戻す。 */
function boardSplitDueRange_(text) {
  const parts = String(text == null ? '' : text).split('〜');
  return {
    from: boardParseDate_(parts[0]) || '',
    to: parts.length > 1 ? (boardParseDate_(parts[1]) || '') : ''
  };
}

function boardArrangeCases_(ss, force) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastRow() < 3) return 0;

  // シートの実際の幅で読む。**足りない幅で読むと、右側の列を書き戻すときに失う**
  const width = Math.max(sheet.getLastColumn(), BOARD_CASE_HEADERS.length);
  const total = sheet.getLastRow() - 1;
  const rows = sheet.getRange(2, 1, total, width).getValues()
    .filter(function (row) { return String(row[BOARD_COL.caseId - 1] || '').trim(); });
  if (rows.length < 2) return 0;

  const rank = function (row) {
    const parts = boardCaseIdParts_(row[BOARD_COL.caseId - 1]);
    return parts.number * 1000 + parts.branch;
  };
  const sorted = rows.slice().sort(function (a, b) {
    const ka = String(a[BOARD_COL.customerId - 1] || '');
    const kb = String(b[BOARD_COL.customerId - 1] || '');
    if (ka !== kb) return ka < kb ? -1 : 1;
    return rank(b) - rank(a);   // 同じお客様の中は新しい依頼が上
  });

  const same = sorted.every(function (row, i) {
    return row[BOARD_COL.caseId - 1] === rows[i][BOARD_COL.caseId - 1];
  });
  if (same && !force) return sorted.length;

  if (!same) {
    sheet.getRange(2, 1, sorted.length, width).setValues(sorted);
    // 空行を詰めたぶん、下に古い内容が残る。消さないと同じ案件が二重に見える
    if (sorted.length < total) {
      sheet.getRange(2 + sorted.length, 1, total - sorted.length, width).clearContent();
    }
    // 数式は行番号を持つ。並べ替えたら必ず入れ直す
    for (let r = 2; r < 2 + sorted.length; r++) {
      boardSetTodoFormula_(sheet, r);
      boardSetOwnerFormula_(sheet, r);
      boardSetEstimateFormula_(sheet, r);
    }
    boardLog_('表示', '案件をお客様ごとに並べ直しました');

    // **高さは行についてこない。** 値を並べ替えると、上の行の高さのまま
    // 別の案件が入る。並べ直したら必ず合わせ直す
    boardFitDetailRows_(sheet);
  }

  // グループの作り直しは重い。並びが変わったときと、セットアップのときだけ
  boardGroupCaseRows_(sheet, sorted);
  return sorted.length;
}

/** お客様ごとに、2件目以降（＝古い依頼）を折りたたむ。 */
function boardGroupCaseRows_(sheet, sorted) {
  const last = sheet.getLastRow();
  for (let i = 0; i < 5 && last >= 2; i++) {
    try {
      sheet.getRange(2, 1, last - 1, 1).shiftRowGroupDepth(-1);
    } catch (err) {
      break;
    }
  }

  let start = 0;
  const close = function (from, to) {
    if (to <= from) return;
    try {
      sheet.getRange(from + 1, 1, to - from, 1).shiftRowGroupDepth(1);
      sheet.getRowGroup(from + 1, 1).collapse();
    } catch (err) {
      boardLog_('表示', '行のグループ化に失敗: ' + err.message);
    }
  };

  for (let i = 0; i < sorted.length; i++) {
    const id = String(sorted[i][BOARD_COL.customerId - 1] || '');
    const prev = i > 0 ? String(sorted[i - 1][BOARD_COL.customerId - 1] || '') : null;
    if (id !== prev) {
      if (start) close(start, i + 1);
      start = i + 2;   // このお客様の先頭行（シート上の行番号）
    }
  }
  if (start) close(start, sorted.length + 1);
}

function boardMigrateCustomers_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  if (!sheet || sheet.getLastColumn() < 2) return;

  const need = BOARD_CUSTOMER_HEADERS.length;
  let headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
  if (headers.join('\t') === BOARD_CUSTOMER_HEADERS.join('\t')) return;

  const short = need - sheet.getMaxColumns();
  if (short > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), short);

  // 途中に足す列は、名前で位置を決めて挿入する。そうしないと右側の中身がずれる
  BOARD_CUSTOMER_HEADERS.forEach(function (name, i) {
    if (i === 0 || headers.indexOf(name) >= 0) return;
    if (headers.indexOf(BOARD_CUSTOMER_HEADERS[i - 1]) < 0) return;
    headers = boardInsertColumnAfter_(sheet, headers, BOARD_CUSTOMER_HEADERS[i - 1], name);
  });

  // **中身の入っている列に、別の見出しを被せない。**
  // 想定と違う並びなら、勝手に直さず知らせるだけにする
  const now = sheet.getRange(1, 1, 1, need).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
  const wrong = BOARD_CUSTOMER_HEADERS.filter(function (name, i) {
    return now[i] && now[i] !== name;
  });
  if (wrong.length > 0) {
    boardLog_('移行', '顧客タブの列が想定と違うため、見出しの更新を見送りました（' + wrong.join('、') + '）');
    return;
  }

  sheet.getRange(1, 1, 1, need).setValues([BOARD_CUSTOMER_HEADERS]);
  boardLog_('移行', '顧客タブの見出しを更新しました');
}

/**
 * 依頼フォームのURLに付ける、推測できない文字列を配る。
 *
 * これが無いと、URLの顧客IDを書き換えるだけで別のお客様の登録内容が見えてしまう。
 * **お客様の操作は何も変わらない。** URLをそのまま開くだけ。
 * 顧客タブの鍵を空にすると、次のセットアップで作り直す。
 */
function boardIssueFormKeys_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const range = sheet.getRange(2, BOARD_CUSTOMER_COL.formKey, sheet.getLastRow() - 1, 1);
  const values = range.getValues();
  let made = 0;
  const next = values.map(function (row) {
    if (String(row[0] || '').trim()) return [row[0]];
    made++;
    return [boardRandomKey_()];
  });

  if (made > 0) {
    range.setValues(next);
    boardLog_('移行', '依頼フォームの鍵を ' + made + ' 件つくりました');
  }
  return made;
}

/**
 * 顧客タブに、そのお客様の依頼フォームのURLをそのまま書く。
 *
 * **鍵だけでは、こちらがすぐに開けない。** 状況を確かめたいときに
 * URLを組み立て直すのは手間なので、押せる形で置いておく。
 * デプロイのURLが変わったときのために、毎回書き直す。
 */
function boardRefreshFormUrls_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  if (!PropertiesService.getScriptProperties().getProperty(BOARD_PROP_WEB_APP_URL)) {
    boardLog_(
      '移行',
      'スクリプトプロパティ BOARD_WEB_APP_URL が空です。' +
        'デプロイ画面のウェブアプリURLを入れてください（入れないと開けないURLになります）'
    );
  }

  const rows = sheet.getLastRow() - 1;
  const ids = sheet.getRange(2, BOARD_CUSTOMER_COL.id, rows, 1).getValues();
  const keys = sheet.getRange(2, BOARD_CUSTOMER_COL.formKey, rows, 1).getValues();
  const range = sheet.getRange(2, BOARD_CUSTOMER_COL.formUrl, rows, 1);
  const current = range.getValues();

  let changed = 0;
  const next = ids.map(function (row, i) {
    const url = boardOrderFormUrl_({
      id: String(row[0] || '').trim(),
      formKey: String(keys[i][0] || '').trim()
    });
    if (url !== String(current[i][0] || '')) changed++;
    return [url];
  });

  if (changed > 0) {
    range.setValues(next);
    boardLog_('移行', '依頼フォームのURLを ' + changed + ' 件書き込みました');
  }
  return changed;
}

/** 読み間違えやすい文字（l・o・0・1）を避けた12文字。 */
function boardRandomKey_() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  const hex = Utilities.getUuid().replace(/-/g, '');
  let key = '';
  for (let i = 0; i < 12; i++) {
    key += chars.charAt(parseInt(hex.substr(i * 2, 2), 16) % chars.length);
  }
  return key;
}

/** 旧ステータス名を新名称へ置き換える。入力規則より先に実行する。 */
function boardRenameStatuses_(sheet) {
  if (sheet.getLastRow() < 2) return;
  // 列番号がずれたまま書き換えると、関係のない列を上書きしてしまう
  if (String(sheet.getRange(1, BOARD_COL.status).getValue() || '').trim() !== 'ステータス') {
    boardLog_('移行', 'ステータス列を特定できないため、名称の書き換えを見送りました');
    return;
  }
  const range = sheet.getRange(2, BOARD_COL.status, sheet.getLastRow() - 1, 1);
  const values = range.getValues();
  let changed = 0;
  const next = values.map(function (row) {
    const name = String(row[0] || '').trim();
    if (BOARD_STATUS_RENAMES[name]) { changed++; return [BOARD_STATUS_RENAMES[name]]; }
    return [row[0]];
  });
  if (changed > 0) {
    range.setDataValidation(null);
    range.setValues(next);
    boardLog_('移行', 'ステータス名を ' + changed + ' 件更新しました');
  }
}

function boardSetupSheet_(ss, name, headers, widths) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);

  const current = sheet.getLastColumn() > 0
    ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map(function (h) { return String(h || '').trim(); })
    : [];
  const sameOrder = current.slice(0, headers.length).join('\t') === headers.join('\t');
  // 見出しが揃っていれば並び順は尊重する。手で並べ替えたものを戻さないため
  const sameSet = headers.every(function (h) { return current.indexOf(h) >= 0; });

  if (!sameSet) {
    // **中身の入っている列に、別の見出しを被せない。**
    // 返送履歴に列を足したとき、ここが古い18列の上に新しい20個の名前を書き、
    // 以降の処理が1つずれた列を読み書きして追跡番号を消してしまった。
    // 列を足すのは移行の役目。ここは名前を付けるだけに留める
    const overlap = Math.min(current.length, headers.length);
    const prefixSame = current.slice(0, overlap).join('\t') === headers.slice(0, overlap).join('\t');
    if (sheet.getLastRow() > 1 && current.length > 0 && !prefixSame) {
      boardLog_('移行', name + ' の見出しが想定と違うため、上書きを見送りました（列の移行が先に必要です）');
    } else {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
  }
  sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), headers.length))
    .setFontWeight('bold')
    .setBackground('#F1EFE8')
    .setVerticalAlignment('middle');
  sheet.setFrozenRows(1);

  // 幅は位置で決まるため、既定の並びのときだけ適用する
  if (widths && (sameOrder || !sameSet)) {
    for (let i = 0; i < widths.length; i++) sheet.setColumnWidth(i + 1, widths[i]);
  }
  return sheet;
}

/** 長文が入る列。折り返さず1行に収めて、一覧を見やすく保つ。 */
// **依頼内容だけは折り返す。** 一覧で真っ先に読みたいのがここで、
// 隠れていると案件ボードを開いても何のご依頼か分からない
const BOARD_CLIPPED_COLS = ['selection', 'formInquiry', 'lastInbound', 'lastOutbound',
  'priceNote', 'teamNote', 'memo'];
const BOARD_ROW_HEIGHT = 50;
/** 依頼内容の高さを見積もるための目安。文字の大きさを変えたらここも変える。 */
const BOARD_DETAIL_CHAR_WIDTH = 14;
const BOARD_DETAIL_LINE_HEIGHT = 18;
const BOARD_DETAIL_PADDING = 10;

/** 「未返信」列に並べるリンクの数。これを超えた分は「+3」のようにまとめる。 */
const BOARD_UNREPLIED_MAX_LINKS = 4;
const BOARD_UNREPLIED_SEPARATOR = ' ・ ';
/** 請求書は送ったが、まだ入金が確認できていないときに出す。 */
const BOARD_UNPAID_LABEL = '未入金あり';

/** 列の幅。並べ替えても効くよう、位置ではなく列の意味で指定する。 */
const BOARD_CASE_WIDTHS = {
  caseId: 90, status: 130, registration: 105, owner: 70, customer: 150,
  shippedAt: 95, tracking: 130,
  qty: 70, receivedQty: 85, shippedQty: 70, returnTracking: 130,
  dueFrom: 95, dueTo: 95, todo: 230, unreplied: 130, unbilled: 160,
  customerId: 70, detail: 300, selection: 90, formInquiry: 160, lastInbound: 200, lastOutbound: 200,
  unitPrice: 70, priceAdjust: 75, flatAdjust: 75, adjustNote: 150, estimate: 100, priceNote: 300,
  carrier: 100, teamNote: 160, guideDraftAt: 95, lastContact: 95, memo: 160, sourceRow: 70
};

function boardApplyCaseFormatting_(sheet) {
  if (sheet.getFrozenColumns() === 0) sheet.setFrozenColumns(4);

  Object.keys(BOARD_CASE_WIDTHS).forEach(function (key) {
    sheet.setColumnWidth(BOARD_COL[key], BOARD_CASE_WIDTHS[key]);
  });

  const maxRows = Math.max(sheet.getMaxRows() - 1, 1);
  // 入力規則はステータス列だけに付ける。列の挿入で他の列へ広がることがあるため一度全部外す
  sheet.getRange(2, 1, maxRows, sheet.getMaxColumns()).setDataValidation(null);
  const statusRange = sheet.getRange(2, BOARD_COL.status, maxRows, 1);
  statusRange.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(BOARD_STATUSES, true)
    .setAllowInvalid(false)
    .build());

  const width = Math.max(sheet.getLastColumn(), BOARD_CASE_HEADERS.length);
  const rowRange = sheet.getRange(2, 1, maxRows, width);
  const todoRange = sheet.getRange(2, BOARD_COL.todo, maxRows, 1);
  const cell = function (col) { return '$' + boardColLetter_(col) + '2'; };

  // 行の色は3種類。急ぎ方の順に、未返信・未請求・自分の番
  const tints = [
    [cell(BOARD_COL.unreplied) + '<>""', '#FDF3E3'],
    [cell(BOARD_COL.unbilled) + '<>""', '#E7F1E9'],
    ['AND(' + cell(BOARD_COL.caseId) + '<>"",' + cell(BOARD_COL.owner) + '="自分")', '#E8F0FE']
  ];
  // 「次にやること」を赤くする言葉
  const urgent = 'REGEXMATCH(' + cell(BOARD_COL.todo) + ',"' +
    ['メールに返信する', '経過', '受取準備', '作業チームへ共有', '請求書を送る', '依頼確定メール'].join('|') +
    '")';

  const rules = [];
  // **色と文字色を1つの条件にまとめる。** シートは当てはまった最初の条件しか
  // 使わない。行の色と赤文字を別々に書くと、赤くなった列だけ色が抜ける。
  // 実際、「次にやること」の列だけ白いままになった
  tints.forEach(function (tint) {
    rules.push(SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND(' + tint[0] + ',' + urgent + ')')
      .setBackground(tint[1])
      .setFontColor('#A32D2D')
      .setRanges([todoRange])
      .build());
  });
  rules.push(SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=' + urgent)
    .setFontColor('#A32D2D')
    .setRanges([todoRange])
    .build());
  tints.forEach(function (tint) {
    rules.push(SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=' + tint[0])
      .setBackground(tint[1])
      .setRanges([rowRange])
      .build());
  });
  sheet.getRange(2, BOARD_COL.owner, maxRows, 1)
    .setHorizontalAlignment('center').setBackground(null).setFontColor(null);
  sheet.getRange(2, BOARD_COL.status, maxRows, 1).setBackground(null).setFontColor(null);

  sheet.getRange(2, BOARD_COL.registration, maxRows, 1)
    .setHorizontalAlignment('center').setFontColor('#5A6A8A');
  sheet.getRange(2, BOARD_COL.unreplied, maxRows, 1).setHorizontalAlignment('center');
  sheet.getRange(2, BOARD_COL.unbilled, maxRows, 1)
    .setHorizontalAlignment('center').setFontColor('#2C7A46');

  sheet.setConditionalFormatRules(rules);

  [BOARD_COL.dueFrom, BOARD_COL.dueTo, BOARD_COL.shippedAt,
   BOARD_COL.guideDraftAt, BOARD_COL.lastContact].forEach(function (col) {
    // 日付列のみ書式を揃える
    sheet.getRange(2, col, maxRows, 1).setNumberFormat('yyyy/mm/dd');
  });

  // 金額の列は円で揃える。マイナスも読めるように符号を出す
  [BOARD_COL.unitPrice, BOARD_COL.priceAdjust, BOARD_COL.flatAdjust,
   BOARD_COL.estimate].forEach(function (col) {
    sheet.getRange(2, col, maxRows, 1).setNumberFormat('[$¥-411]#,##0;[$¥-411]-#,##0');
  });
  // 請求見込みは数式。手で書き換えないよう、色を落として右に寄せる
  sheet.getRange(2, BOARD_COL.estimate, maxRows, 1)
    .setHorizontalAlignment('right').setFontColor('#3D4A66');

  // 問い合わせ内容は折り返して読めるようにする
  // 長文の列は折り返さない。折り返すと1行が数十行分の高さになり一覧にならない
  BOARD_CLIPPED_COLS.forEach(function (key) {
    sheet.getRange(2, BOARD_COL[key], maxRows, 1)
      .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP)
      .setVerticalAlignment('middle');
  });
  sheet.getRange(2, BOARD_COL.detail, maxRows, 1)
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP)
    .setVerticalAlignment('middle');

  // setRowHeights は「データに合わせる」の指定を解除しない。
  // Forced のほうを使わないと、自動調整の行だけ中身に合わせて伸びたままになる
  boardForceRowHeight_(sheet, 2, Math.max(sheet.getMaxRows() - 1, 1));
  // 折り返した依頼内容が全部見えるように、中身のある行だけ高さを合わせる
  boardFitDetailRows_(sheet);

  boardRefreshUnreplied_(sheet.getParent());
  boardRefreshUnbilled_(sheet.getParent());
  boardRefreshTrackingLinks_(sheet.getParent());

  boardApplyGroups_(sheet, BOARD_DETAIL_COLS.map(function (key) { return BOARD_COL[key]; }));
  boardApplyCaseFilter_(sheet);
}

/** メール履歴の幅。確認に使う列を広く、内部用の列を狭く。 */
const BOARD_MAIL_WIDTHS = {
  date: 130, customerId: 70, customerName: 150, from: 200, subject: 230, summary: 400,
  finalText: 400, status: 110, responseType: 200,
  aiFirst: 160, instructions: 160,
  threadId: 120, sentAt: 120, sendAt: 130, messageId: 120, hold: 160
};

/**
 * メール履歴を読みやすい形に整える。
 *
 * 並べ替えはしない。届いた順（＝日時順）に下へ足していく。
 * お客様ごとに見たいときは、見出しの絞り込みから手で並べ替える。
 */
function boardApplyMailFormatting_(sheet) {
  if (!sheet) return;
  const maxRows = Math.max(sheet.getMaxRows() - 1, 1);

  Object.keys(BOARD_MAIL_WIDTHS).forEach(function (key) {
    sheet.setColumnWidth(BOARD_MAIL_COL[key], BOARD_MAIL_WIDTHS[key]);
  });

  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(BOARD_MAIL_COL.customerName);

  // 長文の列は折り返さない。行の高さを揃えて一覧として読めるようにする
  ['summary', 'aiFirst', 'instructions', 'finalText', 'responseType'].forEach(function (key) {
    sheet.getRange(2, BOARD_MAIL_COL[key], maxRows, 1)
      .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP)
      .setVerticalAlignment('middle');
  });
  sheet.getRange(2, 1, maxRows, sheet.getLastColumn()).setVerticalAlignment('middle');
  sheet.getRange(2, BOARD_MAIL_COL.date, maxRows, 1).setNumberFormat('yyyy/mm/dd HH:mm');
  sheet.getRange(2, BOARD_MAIL_COL.customerId, maxRows, 1).setHorizontalAlignment('center');
  boardForceRowHeight_(sheet, 2, maxRows);

  const dataRows = Math.max(sheet.getLastRow() - 1, 0);
  if (dataRows > 0) {
    boardMigrateMailStatuses_(sheet);
    boardBackfillMailDates_(sheet);
    boardStampMailBodies_(sheet);
    for (let row = 2; row <= sheet.getLastRow(); row++) boardSetMailCustomerFormula_(sheet, row);

    // 状態は決まった言葉だけにする。意味は入力時の説明で出す
    sheet.getRange(2, BOARD_MAIL_COL.status, maxRows, 1)
      .setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInList(MAIL_STATUSES, true)
        .setHelpText(MAIL_STATUS_HELP)
        .setAllowInvalid(false)
        .build());

  }

  // 対応中のメールは背景を付けて、案件ボードの色と対応させる
  sheet.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=OR(' + MAIL_OPEN_STATUSES.map(function (s) {
        return '$' + boardColLetter_(BOARD_MAIL_COL.status) + '2="' + s + '"';
      }).join(',') + ')')
      .setBackground('#FDF3E3')
      .setRanges([sheet.getRange(2, 1, maxRows, Math.max(sheet.getLastColumn(), BOARD_MAIL_HEADERS.length))])
      .build()
  ]);

  boardApplyGroups_(sheet, BOARD_MAIL_DETAIL_COLS.map(function (key) { return BOARD_MAIL_COL[key]; }));

  if (sheet.getLastRow() > 1) {
    const existing = sheet.getFilter();
    if (existing) existing.remove();
    sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).createFilter();
  }
}

/** 「お客様」列。顧客IDから会社名（無ければ担当者名）を引く。 */
function boardSetMailCustomerFormula_(sheet, row) {
  const id = '$' + boardColLetter_(BOARD_MAIL_COL.customerId) + row;
  const table = "'" + BOARD_SHEET_CUSTOMERS + "'!$"
    + boardColLetter_(BOARD_CUSTOMER_COL.id) + ':$' + boardColLetter_(BOARD_CUSTOMER_COL.name);
  const lookup = function (col) {
    return 'IFERROR(VLOOKUP(' + id + ',' + table + ',' + col + ',FALSE),"")';
  };
  sheet.getRange(row, BOARD_MAIL_COL.customerName).setFormula(
    '=IF(' + id + '="","",LET(c,' + lookup(BOARD_CUSTOMER_COL.company) +
    ',IF(c<>"",c,' + lookup(BOARD_CUSTOMER_COL.name) + ')))'
  );
}

/**
 * 日時を「記録した時刻」から「メールが届いた日時」に直す。
 * 同じスレッドに複数のメールがあるとき、どれがどれか見分けるための手がかりになる。
 */
function boardBackfillMailDates_(sheet) {
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues();
  let fixed = 0;

  rows.forEach(function (row, i) {
    const messageId = String(row[BOARD_MAIL_COL.messageId - 1] || '').trim();
    if (!messageId) return;
    try {
      const message = GmailApp.getMessageById(messageId);
      if (!message) return;
      const when = message.getDate();
      const now = row[BOARD_MAIL_COL.date - 1];
      if (now instanceof Date && Math.abs(now.getTime() - when.getTime()) < 60000) return;
      sheet.getRange(i + 2, BOARD_MAIL_COL.date).setValue(when);
      fixed++;
    } catch (err) {
      // 消されたメールなどは記録した時刻のままにしておく
    }
  });

  if (fixed > 0) boardLog_('移行', 'メール履歴の日時 ' + fixed + ' 件を受信日時に直しました');
  boardBackfillFormDates_(sheet);
}

/**
 * フォーム回答の行の日時を、記録した時刻から**フォームが送信された日時**に直す。
 *
 * 記録時刻のままだと、あとから読み込んだ古い回答が最新のメールより新しく見え、
 * 「対応を選ぶ」に本当の最新メールではなくフォーム回答が出てしまう。
 *
 * 案件の「元回答行」から `Responses` の送信日時を引く。
 * どの回答に対応するか一意に決まる場合（そのお客様のフォーム行も案件も1つ）だけ直す。
 */
function boardBackfillFormDates_(sheet) {
  const ss = sheet.getParent();
  const source = ss.getSheetByName(BOARD_SOURCE_SHEET);
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!source || source.getLastRow() < 2 || !cases || cases.getLastRow() < 2) return;

  const col = boardResolveSourceColumns_(source);
  if (col.date < 0) return;

  // 顧客ごとの案件の元回答行
  const sourceRows = {};
  cases.getRange(2, 1, cases.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues()
    .forEach(function (row) {
      const id = String(row[BOARD_COL.customerId - 1] || '').trim();
      const at = Number(row[BOARD_COL.sourceRow - 1] || 0);
      if (!id || at < 2) return;
      if (!sourceRows[id]) sourceRows[id] = [];
      sourceRows[id].push(at);
    });

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues();
  const formRows = {};
  rows.forEach(function (row, i) {
    if (String(row[BOARD_MAIL_COL.messageId - 1] || '').trim()) return;
    const id = String(row[BOARD_MAIL_COL.customerId - 1] || '').trim();
    if (!id) return;
    if (!formRows[id]) formRows[id] = [];
    formRows[id].push(i + 2);
  });

  let fixed = 0;
  Object.keys(formRows).forEach(function (id) {
    if (formRows[id].length !== 1) return;
    if (!sourceRows[id] || sourceRows[id].length !== 1) return;
    const at = sourceRows[id][0];
    if (at > source.getLastRow()) return;
    const when = boardParseDate_(source.getRange(at, col.date + 1).getValue());
    if (!(when instanceof Date)) return;
    sheet.getRange(formRows[id][0], BOARD_MAIL_COL.date).setValue(when);
    fixed++;
  });

  if (fixed > 0) boardLog_('移行', 'フォーム回答 ' + fixed + ' 件の日時を送信日時に直しました');
}

/**
 * 受信本文と返信文面の先頭に日時を付ける。
 * 受信本文は受信日時、返信文面は返信した日時（無ければ受信日時）。
 */
function boardStampMailBodies_(sheet) {
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues();
  const received = [];
  const replied = [];
  let stamped = 0;

  rows.forEach(function (row) {
    const at = row[BOARD_MAIL_COL.date - 1];
    const savedAt = row[BOARD_MAIL_COL.sentAt - 1];
    const before = [row[BOARD_MAIL_COL.summary - 1], row[BOARD_MAIL_COL.finalText - 1]];
    // **すでに日時が付いているものは触らない。**
    // 実際に送った時刻を入れ直す処理と時刻が食い違い、毎回17件ずつ
    // 書き換え合っていた。付け足すのは一度きりでよい
    const after = [
      mailHasStamp_(before[0]) ? String(before[0] || '') : mailStamp_(at, before[0]),
      mailHasStamp_(before[1]) ? String(before[1] || '')
        : mailStamp_(savedAt instanceof Date ? savedAt : at, before[1])
    ];
    if (after[0] !== String(before[0] || '') || after[1] !== String(before[1] || '')) stamped++;
    received.push([after[0]]);
    replied.push([after[1]]);
  });

  if (stamped === 0) return;
  sheet.getRange(2, BOARD_MAIL_COL.summary, received.length, 1).setValues(received);
  sheet.getRange(2, BOARD_MAIL_COL.finalText, replied.length, 1).setValues(replied);
  boardLog_('移行', 'メール履歴 ' + stamped + ' 件の本文に日時を付けました');
}

/** サイトの窓口の呼び方を「問い合わせ窓口」にそろえる。既存の依頼内容も書き換える。 */
const BOARD_INTAKE_RENAMES = [{ from: 'お問い合わせフォームより：', to: '問い合わせ窓口より：' }];

function boardMigrateIntakeLabels_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const range = sheet.getRange(2, BOARD_COL.detail, sheet.getLastRow() - 1, 1);
  const values = range.getValues();
  let changed = 0;

  const next = values.map(function (row) {
    let text = String(row[0] || '');
    BOARD_INTAKE_RENAMES.forEach(function (item) {
      if (text.indexOf(item.from) < 0) return;
      text = text.split(item.from).join(item.to);
      changed++;
    });
    return [text];
  });

  if (changed === 0) return 0;
  range.setValues(next);
  boardLog_('移行', '依頼内容 ' + changed + ' 件の「お問い合わせフォーム」を「問い合わせ窓口」に直しました');
  return changed;
}

/** 状態の言い回しを新しいものに揃える。 */
function boardMigrateMailStatuses_(sheet) {
  const range = sheet.getRange(2, BOARD_MAIL_COL.status, sheet.getLastRow() - 1, 1);
  const values = range.getValues();
  let changed = 0;
  const next = values.map(function (row) {
    const now = String(row[0] || '').trim();
    if (!MAIL_STATUS_RENAMES[now]) return row;
    changed++;
    return [MAIL_STATUS_RENAMES[now]];
  });
  if (changed === 0) return;
  range.setDataValidation(null).setValues(next);
  boardLog_('移行', 'メール履歴の状態 ' + changed + ' 件を新しい言い方に直しました');
}

/**
 * 詳細列を折りたたみグループにまとめる。
 *
 * グループは位置でしか作れないため、いま隣り合っている詳細列の範囲ごとに作る。
 * 列を並べ替えたあとに初期セットアップを実行すれば、新しい並びで作り直される。
 */
function boardApplyGroups_(sheet, columns) {
  const width = sheet.getLastColumn();

  // 前回のグループを一度ほどく。深さが残っていると入れ子になっていく
  for (let i = 0; i < 3; i++) {
    try {
      sheet.getRange(1, 1, 1, width).shiftColumnGroupDepth(-1);
    } catch (err) {
      break;
    }
  }

  const detail = {};
  columns.forEach(function (col) { detail[col] = true; });

  let start = 0;
  for (let col = 1; col <= width + 1; col++) {
    if (detail[col]) {
      if (!start) start = col;
      continue;
    }
    if (start && col - start >= 2) {
      try {
        sheet.getRange(1, start, 1, col - start).shiftColumnGroupDepth(1);
        sheet.getColumnGroup(start, 1).collapse();
      } catch (err) {
        boardLog_('表示', '列のグループ化に失敗: ' + err.message);
      }
    }
    start = 0;
  }
}

/** 行の高さを固定する。自動調整が効いている行も含めて揃える。 */
function boardForceRowHeight_(sheet, startRow, numRows) {
  if (numRows < 1) return;
  try {
    sheet.setRowHeightsForced(startRow, numRows, BOARD_ROW_HEIGHT);
  } catch (err) {
    // 古い実行環境向けの控え。自動調整は解除できない
    sheet.setRowHeights(startRow, numRows, BOARD_ROW_HEIGHT);
  }
}

/**
 * 依頼内容が全部見えるよう、行の高さを合わせる。
 *
 * **シートの自動調整（autoResizeRows）は使えない。** 折り返しを切っていても、
 * 最新の受信メールのように中身に改行が入っている列があると、その行数まで
 * 高さを取ってしまう。実際に1行が画面いっぱいになった。
 * 見たいのは依頼内容だけなので、その列の行数から自分で高さを出す。
 */
function boardFitDetailRows_(sheet) {
  const rows = sheet.getLastRow() - 1;
  if (rows < 1) return;
  const width = sheet.getColumnWidth(BOARD_COL.detail);
  sheet.getRange(2, BOARD_COL.detail, rows, 1).getValues()
    .forEach(function (row, i) {
      boardSetDetailHeight_(sheet, i + 2, row[0], width);
    });
}

/** 1行だけ高さを合わせる。案件が増えたときに、その場で整える。 */
function boardFitDetailRow_(sheet, row) {
  if (!sheet || row < 2) return;
  boardSetDetailHeight_(sheet, row,
    sheet.getRange(row, BOARD_COL.detail).getValue(),
    sheet.getColumnWidth(BOARD_COL.detail));
}

function boardSetDetailHeight_(sheet, row, text, width) {
  const height = boardDetailHeight_(text, width);
  if (sheet.getRowHeight(row) === height) return;
  try {
    sheet.setRowHeightsForced(row, 1, height);
  } catch (err) {
    sheet.setRowHeight(row, height);
  }
}

/**
 * 依頼内容が何行になるかから、行の高さを出す。
 *
 * 折り返しの位置はシートしか知らないので、**全角1文字ぶんの幅から見積もる**。
 * 足りないより少し余るほうがよいので、切り上げる。
 */
function boardDetailHeight_(text, width) {
  const perLine = Math.max(1, Math.floor((width - BOARD_DETAIL_PADDING) / BOARD_DETAIL_CHAR_WIDTH));
  let lines = 0;
  String(text == null ? '' : text).split(String.fromCharCode(10)).forEach(function (line) {
    lines += Math.max(1, Math.ceil(boardWideLength_(line) / perLine));
  });
  return Math.max(BOARD_ROW_HEIGHT, lines * BOARD_DETAIL_LINE_HEIGHT + BOARD_DETAIL_PADDING);
}

/** 全角を1、半角を0.5として数えた長さ。 */
function boardWideLength_(line) {
  let n = 0;
  const text = String(line || '');
  for (let i = 0; i < text.length; i++) {
    n += /[\u0020-\u007E\uFF61-\uFF9F]/.test(text.charAt(i)) ? 0.5 : 1;
  }
  return n;
}

/** 見出し行に絞り込みを付ける。ステータス順や担当順に並べ替えて見られるようにする。 */
function boardApplyCaseFilter_(sheet) {
  if (sheet.getLastRow() < 2) return;
  try {
    const existing = sheet.getFilter();
    if (existing) existing.remove();
    sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).createFilter();
  } catch (err) {
    boardLog_('表示', '絞り込みを付けられませんでした: ' + err.message);
  }
}

function boardHideSourceSheets_(ss) {
  ['Config', BOARD_SOURCE_SHEET].forEach(function (name) {
    const sheet = ss.getSheetByName(name);
    if (sheet && !sheet.isSheetHidden() && ss.getSheets().length > 1) sheet.hideSheet();
  });
}

function boardOrderSheets_(ss) {
  const order = [BOARD_SHEET_CASES, BOARD_SHEET_CUSTOMERS, BOARD_SHEET_MAILS,
    BOARD_SHEET_SHIPMENTS, BOARD_SHEET_INVOICES,
    PRICE_SHEET, PRICE_HISTORY_SHEET,
    BOARD_SHEET_TEMPLATES, BOARD_SHEET_KNOWLEDGE, BOARD_SHEET_EXAMPLES,
    BOARD_SHEET_SETTINGS, BOARD_SHEET_LOGS];
  order.forEach(function (name, index) {
    const sheet = ss.getSheetByName(name);
    if (!sheet) return;
    ss.setActiveSheet(sheet);
    ss.moveActiveSheet(index + 1);
  });
  ss.setActiveSheet(ss.getSheetByName(BOARD_SHEET_CASES));
}

// ------------------------------------------------------------
// 初期データ
// ------------------------------------------------------------

/**
 * 設定シートに残す「記録」。切り替えるための値ではなく、読むためのもの。
 * 項目名を（記録）で始めてあり、初期セットアップで灰色にして設定と見分ける。
 */
const BOARD_SETTING_NOTE_PREFIX = '（記録）';
const BOARD_SETTING_NOTES = [
  [BOARD_SETTING_NOTE_PREFIX + '案件が作られる条件',
   'Responses に未取込の行があり、メールアドレスが妥当なとき',
   'フォーム回答1件＝案件1件。同じお客様が2回答えれば案件は2件になる。'
   + '取り込み済みかどうかは案件ボードの「元回答行」列で判断するため、何度実行しても重複しない。'],
  [BOARD_SETTING_NOTE_PREFIX + '取り込み元① 見積もりフォーム',
   'https://sites.google.com/view/sasagepass-estimate/概算見積もり',
   '選択内容・月間予定数・概算単価まで埋まる。このスプレッドシートのスクリプト（gas/mitsumori-form）が '
   + 'Responses タブへ追記する。'],
  [BOARD_SETTING_NOTE_PREFIX + '取り込み元② 問い合わせ窓口',
   'https://sasagepass.com/ の最下部',
   '案件ボードの「依頼内容」が「問い合わせ窓口より：〇〇」で始まる。点数と単価は空になる。'
   + '別プロジェクト（gas/contact-form）が同じ Responses タブへ追記する。'],
  [BOARD_SETTING_NOTE_PREFIX + '案件が作られない経路',
   'メール受信・対応を選ぶ・Squareの操作・顧客タブへの手入力',
   'いずれも案件は増えない。新着メールの読み取りは顧客タブに登録済みのアドレスしか見ないため、'
   + '未登録の相手から届いたメールは検知もしない。'
   + '（2026年9月まで、返送済のお客様からメールが届くと案件を1行作っていた。'
   + 'お礼の一言でも作られてしまうため取りやめた。）']
];

const BOARD_DEFAULT_SETTINGS = [
  ['通知先メールアドレス', 'sasagepass@gmail.com', '②の返信案ができたときの通知先'],
  ['送信元エイリアス', 'info@sasagepass.com', 'メールの差出人。Gmailにエイリアス登録が必要'],
  ['営業所コード', '160652', '案内メールの発送先'],
  ['営業所名', '松原柴垣営業所', ''],
  ['発送先郵便番号', '580-0017', ''],
  ['発送先宛名', '合同会社ケセラセラ', ''],
  ['発送先TEL', '050-6870-8948', 'ヤマト送り状に記載する電話番号'],
  ['品名', '衣類', ''],
  ['ヤマト以外の発送先住所', '大阪府松原市柴垣2丁目515番地の7',
   'ヤマト運輸以外でご発送いただくときの住所。依頼フォームと案内メールに出ます'],
  ['ヤマト以外の発送先宛名', 'ササゲパス第二窓口', ''],
  ['署名待ちリマインド日数', 5, '支払い情報の登録・契約書署名が確認できないまま経過した日数'],
  ['発送待ちリマインド日数', '5, 10',
   'ご依頼受付から何日で、お客様へ発送の催促（T6）を自動送信するか。カンマ区切り。空にすると送らない'],
  ['新着メールの読み取り', 'オン', 'オフにすると定期チェックで新着メールを読み取らない'],
  ['手続き完了の自動送信', 'オン', '支払いと署名の確認後、テンプレT4をお客様へ自動送信する。オフで停止'],
  ['依頼フォームの通知', 'オン',
   '依頼フォームでご依頼・追跡番号が届いたとき、通知先メールアドレスへ知らせる。オフで停止'],
  ['朝のまとめメールの時刻', '8',
   '毎朝この時刻以降に、対応者が「自分」の案件を1通にまとめて通知先へ送る。空にすると送らない'],
  ['発送の催促の自動送信', 'オン',
   'ご発送待ちのまま日が過ぎたお客様へ、テンプレT6を自動送信する。オフで停止'],
  ['依頼受付の自動返信', 'オン',
   '依頼フォームでご依頼が届いたときT10（ご発送のお願い）、追跡番号が届いたときT11（受付完了）を、' +
   'お客様へ自動送信する。オフで両方とも停止'],
  ['請求書送信の手順', boardDefaultInvoiceSteps_(), 'Square手続き画面に表示される手順。実際の操作に合わせて自由に書き換えてください']
].concat(BOARD_SETTING_NOTES);

function boardDefaultInvoiceSteps_() {
  return [
    '1. 下の［Squareで請求書を開く]を押します。',
    '2. 「編集」を開き、「添付ファイルとカスタムフィールド」を表示します。',
    '3. 「Square 契約書」→「新規の契約書」→「サービス利用規約」を選んで保存します。',
    '4. 内容を確認して請求書を送信します。',
    '5. この画面に戻って［送信しました]を押します。'
  ].join('\n');
}

/** 旧手順が既定値のまま残っている場合だけ、新しい手順に差し替える。 */
function boardMigrateSettings_(sheet) {
  if (sheet.getLastRow() < 2) return;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    const key = String(rows[i][0] || '').trim();
    const value = String(rows[i][1] || '');
    if (key === '契約書作成の手順') {
      sheet.deleteRow(i + 2);
      boardLog_('移行', '設定「契約書作成の手順」を削除しました');
    } else if (key === BOARD_SETTING_NOTE_PREFIX + '取り込み元② お問い合わせフォーム') {
      // 「問い合わせ窓口」に名前を変えたときの古い行。同じことが二重に並んでいた
      sheet.deleteRow(i + 2);
      boardLog_('移行', '設定「取り込み元② お問い合わせフォーム」を削除しました（問い合わせ窓口の行と重複）');
    } else if (key === '発送待ちリマインド日数' && (value === '7' || Number(value) === 7)) {
      // 使われていない既定値のまま残っていた。実際に催促を送る日数に置き換える
      sheet.getRange(i + 2, 2).setValue('5, 10');
      sheet.getRange(i + 2, 3).setValue(
        'ご依頼受付から何日で、お客様へ発送の催促（T6）を自動送信するか。カンマ区切り。空にすると送らない');
      boardLog_('移行', '設定「発送待ちリマインド日数」を 5, 10 に変えました');
    } else if (key === '返信案の自動チェック') {
      // 検知の時点では返信案を作らなくなったため、実態に合う名前に変える。オン/オフの値はそのまま
      sheet.getRange(i + 2, 1).setValue('新着メールの読み取り');
      sheet.getRange(i + 2, 3).setValue('オフにすると定期チェックで新着メールを読み取らない');
      boardLog_('移行', '設定「返信案の自動チェック」を「新着メールの読み取り」に変更しました');
    } else if (key === '請求書送信の手順' && value.indexOf('既存の契約書') >= 0) {
      sheet.getRange(i + 2, 2).setValue(boardDefaultInvoiceSteps_());
      boardLog_('移行', '設定「請求書送信の手順」を更新しました');
    }
  }
}

/** 既存の値は上書きせず、未登録・空欄の項目だけを補う。 */
function boardSeedSettings_(sheet) {
  const existing = {};
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues().forEach(function (row, i) {
      if (row[0]) existing[String(row[0]).trim()] = { row: i + 2, value: row[1] };
    });
  }
  BOARD_DEFAULT_SETTINGS.forEach(function (item) {
    const note = item[0].indexOf(BOARD_SETTING_NOTE_PREFIX) === 0;
    const hit = existing[item[0]];
    if (!hit) {
      sheet.appendRow(item);
    } else if (note) {
      // 記録は切り替えるための値ではないので、常に最新の内容にしておく
      sheet.getRange(hit.row, 2, 1, 2).setValues([[item[1], item[2]]]);
    } else {
      if (hit.value === '' || hit.value === null) {
        sheet.getRange(hit.row, 2).setValue(item[1]);
      }
      // **説明書きは、選んだ値ではなく取扱説明。** 中身が変わったのに
      // 古い説明が残ると、どちらが本当か分からなくなる
      sheet.getRange(hit.row, 3).setValue(item[2]);
    }
  });
  boardStyleSettingNotes_(sheet);
}

/** 記録の行は灰色にして、切り替える設定と見分けられるようにする。 */
function boardStyleSettingNotes_(sheet) {
  if (sheet.getLastRow() < 2) return;
  const rows = sheet.getLastRow() - 1;
  const names = sheet.getRange(2, 1, rows, 1).getValues();

  names.forEach(function (row, i) {
    const note = String(row[0] || '').indexOf(BOARD_SETTING_NOTE_PREFIX) === 0;
    sheet.getRange(i + 2, 1, 1, BOARD_SETTINGS_HEADERS.length)
      .setBackground(note ? '#F1EFE8' : null)
      .setFontColor(note ? '#5F5E5A' : null);
  });
  sheet.getRange(2, 1, rows, BOARD_SETTINGS_HEADERS.length)
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP)
    .setVerticalAlignment('top');
}

function boardSeedKnowledge_(sheet) {
  if (sheet.getLastRow() > 1) return;
  const now = new Date();
  sheet.getRange(2, 1, 5, 3).setValues([
    ['回答方針', '撮影機材はスマートフォンでの撮影は行っていない。ミラーレスまたは一眼レフを使用。ただし商品画像は容量圧縮を行うため状況に応じて使い分けており、個別の機種・設定は答えない。品質は納品画像で確認いただく。', now],
    ['回答方針', 'クリーニングの洗剤・乾燥方法・アイロンの当て方は、素材や状態に応じて弊社判断で行う。一律の手順はないため個別工程の案内は控える。「この工程は不要」という指定には対応する。', now],
    ['回答方針', '破損・紛失の補償制度は設けていない。外部保険や金額を定めた補償の取り決めは難しい。弊社作業に起因すると判断できる場合は修理費用の負担など誠実に対応する。高額商品や破損リスクの高い商品は依頼を控えるか事前相談を依頼する。', now],
    ['回答方針', '弊社への発送はお客様負担、返送は弊社負担。発送方法・梱包に指定を設けていないのは、お客様が簡単に送れるようにするための配慮であり、発送時の送料をご負担いただいている理由の一つでもある。', now],
    ['回答方針', '数量割引は月間50点以上が対象。初回契約料・基本料金はなく、依頼のない月に費用は発生しない。', now]
  ]);
}

function boardSetupTemplates_(ss) {
  let sheet = ss.getSheetByName(BOARD_SHEET_TEMPLATES);
  if (!sheet) sheet = ss.insertSheet(BOARD_SHEET_TEMPLATES);

  boardMigrateTemplates_(sheet);

  sheet.getRange(1, 1, BOARD_TEMPLATE_ROWS.length, 1)
    .setValues(BOARD_TEMPLATE_ROWS.map(function (label) { return [label]; }))
    .setFontWeight('bold')
    .setBackground('#F1EFE8')
    .setVerticalAlignment('top');
  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(1);
  sheet.setColumnWidth(1, 90);

  boardSeedTemplates_(sheet);
  boardMigrateTemplateNames_(sheet);
  boardMigrateQuoteTax_(sheet);
  boardMigrateTemplateNotes_(sheet);
  boardMigrateShipBackNextOrder_(sheet);
  boardRemoveUnusedTemplates_(sheet);
  boardMigrateDoneFormLink_(sheet);
  boardMigrateShipBackDetail_(sheet);
  boardMigrateQuoteTemplate_(sheet);
  boardMigrateReceivedCount_(sheet);
  boardMigrateNextOrderBlock_(sheet);
  boardMigrateStartDateLines_(sheet);
  boardMigrateShipPrompt_(sheet);
  boardMigrateTrackingUrl_(sheet);
  boardMigrateDeliveryLinks_(sheet);

  const last = sheet.getLastColumn();
  if (last > 1) {
    for (let c = 2; c <= last; c++) sheet.setColumnWidth(c, BOARD_TEMPLATE_COL_WIDTH);
    sheet.getRange(1, 2, BOARD_TEMPLATE_ROWS.length, last - 1)
      .setWrap(true)
      .setVerticalAlignment('top');
    sheet.getRange(1, 2, 1, last - 1).setFontWeight('bold');
  }
  sheet.setRowHeight(BOARD_TEMPLATE_ROW.body, BOARD_TEMPLATE_BODY_HEIGHT);
  return sheet;
}

/** 旧レイアウト（1行＝1テンプレート）を、縦横入れ替えた構成へ変換する。 */
function boardMigrateTemplates_(sheet) {
  if (String(sheet.getRange(1, 1).getValue() || '').trim() !== 'ID') return;

  const rows = sheet.getLastRow() > 1
    ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues()
      .filter(function (row) { return String(row[0] || '').trim(); })
    : [];

  sheet.clear();
  const values = BOARD_TEMPLATE_ROWS.map(function (label, index) {
    return [label].concat(rows.map(function (row) { return row[index]; }));
  });
  sheet.getRange(1, 1, values.length, rows.length + 1).setValues(values);
  boardLog_('移行', 'テンプレを縦横入れ替えた構成に変換しました（' + rows.length + '件）');
}

const BOARD_NOTE_ESTIMATE = '　※上記受付開始日に到着した際のおおよその目安です。';
const BOARD_NOTE_FIRST = '　※初回のみ、ストア情報登録のため、通常より大幅に納期をいただいております。';
const BOARD_NOTE_OLD = '※納期は商品到着後の状況により前後する場合がございます';

/**
 * すでに作成済みのテンプレートに、納期に関する注意書きを差し込む。
 * 既存の本文を尊重し、注意書きが無い場合だけ納期行の直後に追加する。
 */
/**
 * テンプレの「名称」を新しい呼び方に合わせる。
 *
 * 名称はコードから読んでいない（読むのは 項目・件名・本文 だけ）ので、
 * 中身の動きには影響しない。呼び方をそろえるためだけの書き換え。
 * **元の名称と一致するときだけ**変えるので、手で付けた名前は残る。
 */
const BOARD_TEMPLATE_RENAMES = [
  { id: 'T2', from: '案内メール（依頼確定時）', to: '依頼確定' },
  { id: 'T2', from: '依頼確定', to: '依頼確定（初回）' }
];

/**
 * 使わなくなったテンプレを消す。
 *
 * T2B（依頼確定・2回目以降）は依頼フォームに置き換わった。
 * **一度も使われていないことを確かめてある。** 中身を書き換えていれば残す。
 */
function boardRemoveUnusedTemplates_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return 0;

  // T2（依頼確定・初回）は、依頼フォーム → Squareの登録請求書 → 手続き完了（T4）に
  // 置き換わった。T2B も同じく依頼フォームに置き換わっている
  const gone = { T2: '依頼フォームとT4に置き換え', T2B: '依頼フォームに置き換え' };
  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  let removed = 0;
  for (let c = ids.length - 1; c >= 1; c--) {
    const id = String(ids[c] || '').trim();
    if (!gone[id]) continue;
    sheet.deleteColumn(c + 1);
    removed++;
    boardLog_('移行', 'テンプレ ' + id + ' を削除しました（' + gone[id] + '）');
  }
  return removed;
}

function boardMigrateTemplateNames_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  BOARD_TEMPLATE_RENAMES.forEach(function (item) {
    for (let c = 1; c < ids.length; c++) {
      if (String(ids[c] || '').trim() !== item.id) continue;
      const cell = sheet.getRange(BOARD_TEMPLATE_ROW.name, c + 1);
      if (String(cell.getValue() || '').trim() !== item.from) return;
      cell.setValue(item.to);
      boardLog_('移行', 'テンプレ ' + item.id + ' の名称を「' + item.to + '」に変更しました');
      return;
    }
  });
}

/**
 * T1 の金額表記に「税抜」を明記する。
 * 単価は税抜で、請求時に消費税を加算する。以前の文面は税込と読めてしまっていた。
 */
function boardMigrateQuoteTax_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  const note = '※表示の金額はすべて税抜です。ご請求時に消費税を加算いたします。';

  for (let c = 1; c < ids.length; c++) {
    if (String(ids[c] || '').trim() !== 'T1') continue;
    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    let body = String(cell.getValue() || '');
    if (!body) return;

    const before = body;
    if (body.indexOf('／点（税抜）') < 0) body = body.replace('／点', '／点（税抜）');
    if (body.indexOf(note) < 0 && body.indexOf('※数量割引') >= 0) {
      body = body.replace('※数量割引', note + '\n※数量割引');
    }
    if (body === before) return;

    cell.setValue(body);
    boardLog_('移行', 'テンプレ T1 の金額表記に「税抜」を明記しました');
    return;
  }
}

/**
 * T9 に「次回のご依頼について」を足す。
 *
 * 返送の連絡は、次のご依頼をいただく最良のきっかけになる。
 * すでにテンプレを作ったあとのスプレッドシートにも行き渡らせる。
 * **手で書き換えた本文は壊さない。** 見出しが無いときだけ、締めの前に差し込む。
 */
/**
 * T9 の依頼内容を、料金抜きの差し込みに切り替える。
 *
 * オプションごとの単価は数量で変わるため、実際の請求額と一致しない。
 * 月間予定数も、実際に返送した点数とは別のもの。返送の連絡では出さない。
 */
function boardMigrateShipBackDetail_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  for (let c = 1; c < ids.length; c++) {
    if (String(ids[c] || '').trim() !== 'T9') continue;
    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    const body = String(cell.getValue() || '');
    if (!body || body.indexOf('{{依頼内容}}') < 0) return;

    cell.setValue(body.replace('{{依頼内容}}', function () { return '{{依頼内容（料金なし）}}'; }));
    boardLog_('移行', 'テンプレ T9 の依頼内容から料金表示を外しました');
    return;
  }
}

/**
 * すでにあるT4に、依頼フォームのご案内を入れる。
 *
 * T4は**唯一の自動送信メール**。ここが古いままだと、契約が済んだお客様に
 * 使えるようになったフォームを知らせられない。
 * **手で書き換えた本文は壊さない。** 差し込みがまだ無いときだけ入れる。
 */
function boardMigrateDoneFormLink_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];

  for (let c = 1; c < ids.length; c++) {
    if (String(ids[c] || '').trim() !== 'T4') continue;
    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    const body = String(cell.getValue() || '');
    if (!body || body.indexOf('{{依頼フォームURL}}') >= 0) return;

    // **手で書き換えた本文から、行を消さない。**
    // 実際にT4は大きく書き換えられていた。要らなくなった段落は人が判断する
    cell.setValue(boardInsertBeforeClosing_(body, boardOrderFormBlock_()));
    boardLog_('移行', 'テンプレ T4 に依頼フォームのご案内を追加しました');
    return;
  }
}

/**
 * T8の納品データの段落を、差し込み（{{納品データ}}）に置き換える。
 *
 * これまでは「【ここに納品データのURLを貼ってください】」を手で書き換えていた。
 * 商品画像だけのときも採寸データの行が残り、不自然になっていた。
 */
function boardMigrateDeliveryLinks_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  for (let c = 1; c < ids.length; c++) {
    if (String(ids[c] || '').trim() !== 'T8') continue;

    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    const body = String(cell.getValue() || '');
    if (!body || body.indexOf('{{納品データ}}') >= 0) return;   // 済んでいる

    const next = boardReplaceBlock_(body, '■ 納品データ', J8_([
      '━━━━━━━━━━━━━━━━━━━━',
      '■ 納品データ',
      '━━━━━━━━━━━━━━━━━━━━',
      '{{納品データ}}',
      ''
    ]));
    if (next === body) return;   // 見出しが見つからなければ、手を入れない

    cell.setValue(next);
    boardLog_('移行', 'テンプレ T8 の納品データを、URL欄から差し込む形にしました');
    return;
  }
}

/** 改行でつなぐだけ。上の置き換えを読みやすくするための小道具。 */
function J8_(lines) {
  return lines.join(String.fromCharCode(10));
}

/**
 * 「━━━」で囲まれた見出しから、次の見出しの手前までを差し替える。
 * **その枠だけを入れ替える。** 前後に書き足された文章は残す。
 */
function boardReplaceBlock_(body, heading, block) {
  const lines = String(body || '').split(String.fromCharCode(10));
  const at = lines.findIndex(function (line) { return line.indexOf(heading) >= 0; });
  if (at < 0) return body;

  const from = at > 0 && lines[at - 1].indexOf('━') >= 0 ? at - 1 : at;
  let to = lines.length;
  for (let i = at + 2; i < lines.length; i++) {
    if (lines[i].indexOf('━') >= 0 && lines[i + 1] && lines[i + 1].indexOf('■') >= 0) { to = i; break; }
  }
  return lines.slice(0, from).concat(block.split(String.fromCharCode(10)), lines.slice(to))
    .join(String.fromCharCode(10));
}

/**
 * 締めのあいさつの手前に差し込む。見つからなければ末尾に足す。
 * **もとの行は消さない。**
 */
function boardInsertBeforeClosing_(body, block) {
  const lines = String(body || '').split(String.fromCharCode(10));
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/よろしくお願い(いた)?し?ま?す|申し上げます/.test(lines[i])) {
      lines.splice(i, 0, block);
      return lines.join(String.fromCharCode(10));
    }
  }
  return lines.join(String.fromCharCode(10)) + String.fromCharCode(10) + block;
}

/** T4に差し込む、依頼フォームのご案内。 */
function boardOrderFormBlock_() {
  return [
    'これより、下記のご依頼フォームをお使いいただけます。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ ご依頼フォーム',
    '━━━━━━━━━━━━━━━━━━━━',
    '{{依頼フォームURL}}',
    '',
    '・発送先のご案内も、こちらに表示しております。',
    '・ご発送後は、運送業者と追跡番号をこのフォームにご入力ください。',
    '　そこまでで、ご依頼の完了となります。',
    '・次回以降のご依頼も、このフォームからお送りいただけます。',
    '　前回と同じ内容をあらかじめお選びした状態で開きますので、',
    '　点数と発送予定のご入力だけで承ります。',
    '',
    'このURLはお客様専用です。お手数ですが、お手元に保存してお使いください。',
    '',
    ''
  ].join('\n');
}

function boardMigrateShipBackNextOrder_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  const closing = '引き続きどうぞよろしくお願い申し上げます。';

  for (let c = 1; c < ids.length; c++) {
    if (String(ids[c] || '').trim() !== 'T9') continue;
    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    const body = String(cell.getValue() || '');
    if (!body || body.indexOf('■ 次回のご依頼について') >= 0) return;
    if (body.indexOf(closing) < 0) return;

    cell.setValue(body.replace(closing, function () {
      return boardNextOrderBlock_() + closing;
    }));
    boardLog_('移行', 'テンプレ T9 に次回のご依頼のご案内を追加しました');
    return;
  }
}

/** 返送の連絡に添える、次のご依頼のご案内。 */
function boardNextOrderBlock_() {
  return [
    '━━━━━━━━━━━━━━━━━━━━',
    '■ 次回のご依頼について',
    '━━━━━━━━━━━━━━━━━━━━',
    '次回からは、本メールへのご返信で下記の2点をお知らせいただくだけで承ります。',
    '',
    '　・ご依頼予定数　：　　　点',
    '　・ご発送予定日　：　　月　　日',
    '',
    'ご依頼内容（撮影・採寸・クリーニングなど）に変更がある場合のみ、',
    'あわせてご希望をお書き添えください。変更がなければご記入は不要です。',
    '',
    '・ご依頼予定数はおおよそで構いません。実際の点数が前後しても問題ございません。',
    '　2〜3回のご依頼にわたって調整いたしますので、そのままお送りください。',
    '・ご発送予定日も多少前後して構いません。',
    '　ただしお預かりの状況によって納期は変わりますので、ご連絡をいただいた時点で、',
    '　受付開始日と納期の目安をあらためてご案内いたします。',
    '',
    'お知らせいただき次第、発送先とスケジュールをご案内いたします。',
    'どうぞお気軽にご連絡ください。',
    '',
    ''
  ].join('\n');
}

function boardMigrateTemplateNotes_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  let updated = 0;

  for (let c = 1; c < ids.length; c++) {
    const id = String(ids[c] || '').trim();
    if (id !== 'T4') continue;

    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    const body = String(cell.getValue() || '');
    if (!body || body.indexOf('{{納期予定}}') < 0) continue;
    // 旧仕様の差し込み変数は、そのまま本文として読める文章に置き換える
    let lines = body.replace('{{初回注記}}', BOARD_NOTE_FIRST).split('\n');
    const hasEstimate = lines.some(function (l) { return l.indexOf(BOARD_NOTE_ESTIMATE.trim()) >= 0; });
    const hasFirst = lines.some(function (l) { return l.indexOf(BOARD_NOTE_FIRST.trim()) >= 0; });
    if (hasEstimate && hasFirst) {
      if (lines.join('\n') !== body) { cell.setValue(lines.join('\n')); updated++; }
      continue;
    }

    let index = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].indexOf('{{納期予定}}') >= 0) { index = i; break; }
    }
    if (index < 0) continue;

    const notes = [];
    if (!hasEstimate) notes.push(BOARD_NOTE_ESTIMATE);
    if (!hasFirst) notes.push(BOARD_NOTE_FIRST);

    const following = lines[index + 1] || '';
    const replaceCount = following.indexOf(BOARD_NOTE_OLD) >= 0 ? 1 : 0;
    lines.splice.apply(lines, [index + 1, replaceCount].concat(notes));

    cell.setValue(lines.join('\n'));
    updated++;
  }

  if (updated > 0) boardLog_('移行', 'テンプレ ' + updated + ' 件に納期の注意書きを追加しました');
}

/**
 * 既存の見積もり回答（T1）に、テスト点数の訂正と、伺いたい情報の枠を反映する。
 * 手を入れた箇所は残し、足りないものだけを補う。
 */
function boardMigrateQuoteTemplate_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  for (let c = 1; c < ids.length; c++) {
    if (String(ids[c] || '').trim() !== 'T1') continue;

    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    let body = String(cell.getValue() || '');
    if (!body) return;
    const before = body;

    body = body.replace('・テストのご依頼は10点から承っております。', boardQuoteTestLine_());
    // 伺いたい情報の枠は、依頼フォームに置き換わった
    if (body.indexOf('■ ご依頼にあたって伺いたい情報') >= 0) {
      body = boardReplaceBlock_(body, '■ ご依頼にあたって伺いたい情報', boardQuoteIntakeBlock_());
    } else if (body.indexOf('{{依頼フォームURL}}') < 0) {
      body = body.replace(
        'ご不明な点やご希望条件のご相談がございましたら',
        boardQuoteIntakeBlock_() + '\n\nご不明な点やご希望条件のご相談がございましたら'
      );
      if (body.indexOf('{{依頼フォームURL}}') < 0) {
        body = body + '\n\n' + boardQuoteIntakeBlock_();
      }
    }
    body = body.replace(
      'ご依頼をご希望の場合は、その旨ご連絡いただけましたら、発送先・発送方法をご案内いたします。\n', ''
    );

    if (body !== before) {
      cell.setValue(body);
      boardLog_('移行', '見積もり回答テンプレを更新しました');
    }
    return;
  }
}

function boardSeedTemplates_(sheet) {
  const last = sheet.getLastColumn();
  const existing = {};
  if (last > 1) {
    sheet.getRange(BOARD_TEMPLATE_ROW.id, 2, 1, last - 1).getValues()[0].forEach(function (id) {
      if (id) existing[String(id).trim()] = true;
    });
  }

  const seeds = [
    ['T1', '見積もり回答', '【ササゲパス】お見積もりのご案内', boardDefaultQuoteBody_(), 'フォーム回答への初回返信'],
    ['T3', 'ご依頼を承りました（納期のご案内）', '【ササゲパス】ご依頼を承りました（納期のご案内）', boardDefaultDueNoticeBody_(), '追跡番号をいただいたあとに送る。納期予定（自）が未入力なら送信できない'],
    ['T4', '手続き完了のご連絡', '【ササゲパス】お手続きを確認いたしました', boardDefaultDoneBody_(), '署名・カード登録の確認後に送る'],
    ['T5', 'リマインド（手続き未完了）', '【ササゲパス】お手続きのご確認', boardDefaultRemindPaymentBody_(), '請求書を送ってから一定日数が経っても署名・支払いが確認できないとき'],
    ['T6', 'リマインド（追跡番号未着）', '【ササゲパス】ご発送状況のご確認', boardDefaultRemindShippingBody_(), '発送の連絡も荷物の到着もないとき'],
    ['T7', 'お預かり完了のご連絡', '【ササゲパス】商品をお預かりいたしました', boardDefaultReceivedBody_(), '商品が到着したとき'],
    ['T8', '作業完了・データ納品のご連絡', '【ササゲパス】作業が完了いたしました（データ納品のご案内）', boardDefaultDeliveryBody_(), '作業が完了し、納品データを共有するとき。**納品URLは手入力**。入れないと送信できない'],
    ['T9', '返送開始のお知らせ', '【ササゲパス】商品の返送を開始いたしました', boardDefaultShipBackBody_(), '**この送信が月々のご請求の対象になる**。点数と追跡番号は画面で入力し、返送履歴にも残る'],
    ['T10', 'ご依頼を受け付けました（ご発送のお願い）', '【ササゲパス】ご依頼を受け付けました（ご発送のお願い）',
     boardDefaultOrderThanksBody_(), '依頼フォームでご依頼が届いたとき、**自動で送る**。設定「依頼受付の自動返信」で止められる'],
    ['T11', 'ご依頼の受付が完了しました', '【ササゲパス】ご依頼の受付が完了いたしました',
     boardDefaultOrderDoneBody_(), '依頼フォームで追跡番号が届いたとき、**自動で送る**。設定「依頼受付の自動返信」で止められる'],
    ['S1', 'Square請求書（登録手数料220円）', SQUARE_INVOICE_TITLE, squareInvoiceDescription_(), '過去の請求書と同一の文面。Squareの請求書メッセージ欄に入る'],
    ['S2', 'Square請求書（月々のご利用料金）', 'ササゲパス利用料金', boardDefaultUsageInvoiceBody_(), '「今月の請求書を作成」で作る請求書のメッセージ欄に入る。件名は月ごとに自動で付く']
  ];
  let col = Math.max(sheet.getLastColumn(), 1);
  seeds.forEach(function (seed) {
    if (existing[seed[0]]) return;
    col++;
    sheet.getRange(1, col, BOARD_TEMPLATE_ROWS.length, 1)
      .setValues(seed.map(function (value) { return [value]; }));
  });
}

/**
 * ご依頼を受け付けたときの自動返信（T10）。
 *
 * **いちばん伝えたいのは「まだ終わっていない」こと。** 依頼内容を送っただけで
 * 済んだと思われると、荷物が届かないまま日が過ぎる。発送先もここに入れて、
 * フォームを開き直さなくても発送できるようにする。
 */
function boardDefaultOrderThanksBody_() {
  return [
    '{{会社名}}',
    '{{担当者名}} 様',
    '',
    'お世話になっております。ササゲパス運営事務局です。',
    'ご依頼フォームよりお申し込みをいただき、誠にありがとうございます。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ ご依頼はまだ完了しておりません',
    '━━━━━━━━━━━━━━━━━━━━',
    '商品をご発送いただいたあと、ご依頼フォームより',
    '追跡番号をお送りください。',
    'お送りいただいた時点で、ご依頼の受付が完了いたします。',
    '',
    '　ご依頼フォーム：{{依頼フォームURL}}',
    '',
    '追跡番号のご連絡がない場合、お荷物をお受け取りできなかったり、',
    '作業が後回しになる場合がございます。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ 今回のご依頼内容',
    '━━━━━━━━━━━━━━━━━━━━',
    '　ご依頼内容　：{{依頼内容（料金なし）}}',
    '　ご依頼予定数：{{予定点数}}点',
    '',
    '※ 点数が変わった場合は、ご依頼フォームから予定数をお直しください。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ 発送先',
    '━━━━━━━━━━━━━━━━━━━━',
    'ヤマト運輸の「営業所止め」でご発送ください。',
    '',
    '　営業所コード　：{{営業所コード}}',
    '　営 業 所 名　：{{営業所名}}',
    '　〒{{発送先郵便番号}}　大阪府松原市',
    '　{{発送先宛名}}',
    '　電 話 番 号　：{{発送先TEL}}',
    '　品　　　名　：{{品名}}',
    '',
    '・ヤマト運輸のWeb集荷をご利用の場合は、上記の営業所コードをご入力ください。',
    '・手書きの送り状の場合は上記のとおりご記入のうえ、',
    '　伝票右下の「営業所受け取りサービス」へのチェックを必ずお願いいたします。',
    '',
    'ヤマト運輸以外でご発送の場合は、下記へお願いいたします。',
    '',
    '　〒{{発送先郵便番号}}　{{ヤマト以外の発送先住所}}',
    '　{{ヤマト以外の発送先宛名}}',
    '　電 話 番 号　：{{発送先TEL}}',
    '　品　　　名　：{{品名}}',
    '',
    '※ ヤマト運輸のほうが受け取り・検品が早く進むため、先に受付をさせていただくことがございます。',
    '',
    '引き続きどうぞよろしくお願い申し上げます。'
  ].join(String.fromCharCode(10));
}

/**
 * 追跡番号をいただいたときの自動返信（T11）。
 *
 * **ここでご依頼が完了したことを、はっきりお伝えする。** T10で「まだ完了
 * していません」とお願いした分、完了もこちらから伝えないと収まりが悪い。
 * 納期は荷物を開けて数えるまで決められないので、**受付・検品後**とお伝えする。
 * 「到着後」と書くと、届いた当日に返信が来ると思われてしまう。
 */
function boardDefaultOrderDoneBody_() {
  return [
    '{{会社名}}',
    '{{担当者名}} 様',
    '',
    'お世話になっております。ササゲパス運営事務局です。',
    '追跡番号のご連絡をいただき、誠にありがとうございます。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ ご依頼の受付が完了いたしました',
    '━━━━━━━━━━━━━━━━━━━━',
    '　運送業者　：{{運送業者}}',
    '　追跡番号　：{{追跡番号}}',
    '　ご依頼内容：{{依頼内容（料金なし）}}',
    '　ご依頼点数：{{予定点数}}点',
    '',
    'お荷物の受付・検品が済みましたら、点数の確認結果と',
    '納期の目安を、改めてメールにてご連絡いたします。',
    'それまで今しばらくお待ちくださいませ。',
    '',
    'ご不明な点がございましたら、このメールへご返信ください。',
    '',
    '引き続きどうぞよろしくお願い申し上げます。'
  ].join(String.fromCharCode(10));
}

/**
 * 2回目以降の依頼確定（T2B）。
 *
 * カード登録と契約書署名は初回だけなので、その案内をまるごと省く。
 * 「初回のみ納期を長くいただく」旨の注記も外し、月々のご請求の説明を添える。
 */
/**
 * 納期のご案内（T3）。追跡番号をいただいたあとに送る。
 *
 * 発送先も支払い方法も書かない。**そこは依頼フォームとSquareが受け持つ。**
 * ここでお伝えするのは、お預かりする内容と納期だけ。
 */
function boardDefaultDueNoticeBody_() {
  return [
    '{{会社名}}',
    '{{担当者名}} 様',
    '',
    'お世話になっております。ササゲパス運営事務局です。',
    'ご依頼と追跡番号のご連絡をいただき、ありがとうございます。',
    '',
    '下記の内容で承りましたので、ご確認をお願いいたします。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ お預かりする内容',
    '━━━━━━━━━━━━━━━━━━━━',
    '　ご依頼内容　：{{依頼内容（料金なし）}}',
    '　ご依頼点数　：{{予定点数}}点',
    '　納期の目安　：{{納期予定}}',
    '',
    '　※お預かりした商品の状態により、前後する場合がございます。',
    '　※{{メモ}}',
    '',
    '商品の到着後、あらためて検品の状況をご連絡いたします。',
    '',
    'ご不明な点がございましたら、本メールへのご返信にてお気軽にご連絡ください。',
    '引き続きどうぞよろしくお願い申し上げます。'
  ].join('\n');
}

function boardDefaultGuideRepeatBody_() {
  return [
    '{{会社名}}',
    '{{担当者名}} 様',
    '',
    'お世話になっております。ササゲパス運営事務局です。',
    'いつもご利用いただき、誠にありがとうございます。',
    '下記のとおりご案内いたしますので、ご確認をお願いいたします。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ ご依頼内容',
    '━━━━━━━━━━━━━━━━━━━━',
    '　ご依頼内容　：{{依頼内容}}',
    '　ご依頼点数　：{{予定点数}}点',
    '　単　　　価　：{{単価}}／点',
    '　受付開始日　：{{受付開始日}}',
    '　納期の目安　：{{納期予定}}',
    '　※上記受付開始日に到着した際のおおよその目安です。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ ご請求について',
    '━━━━━━━━━━━━━━━━━━━━',
    '今回のご利用ぶんは月末締めでまとめ、',
    'ご登録いただいているカードより自動でお支払いいただきます。',
    'お客様にてお手続きいただく必要はございません。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ 発送先',
    '━━━━━━━━━━━━━━━━━━━━',
    'ヤマト運輸の「営業所止め」でご発送ください。',
    '',
    '　営業所コード　：{{営業所コード}}',
    '　営 業 所 名　：{{営業所名}}',
    '　〒{{発送先郵便番号}}　大阪府松原市',
    '　{{発送先宛名}}',
    '　電 話 番 号　：{{発送先TEL}}',
    '　品　　　名　：{{品名}}',
    '',
    '・ヤマト運輸のWeb集荷をご利用の場合は、上記の営業所コードをご入力ください。',
    '・手書きの送り状の場合は上記のとおりご記入のうえ、',
    '　伝票右下の「営業所受け取りサービス」へのチェックを必ずお願いいたします。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ 発送にあたってのお願い',
    '━━━━━━━━━━━━━━━━━━━━',
    '・梱包方法に指定はございません。ご都合のよい方法で結構です。',
    '・ご発送後、このメールにそのままご返信いただく形で、',
    '　送り状のお問い合わせ番号（追跡番号）またはお控えの写真をお送りください。',
    '・商品の状態に応じて、弊社判断で必要なメンテナンスを行います。',
    '　手を加えてほしくない商品がある場合は、',
    '　「メンテナンス不要」とわかる形でご発送ください。',
    '',
    'ご不明な点がございましたら、本メールへのご返信にてお気軽にご連絡ください。',
    '引き続きどうぞよろしくお願い申し上げます。'
  ].join('\n');
}

function boardDefaultQuoteBody_() {
  return [
    '{{会社名}}',
    '{{担当者名}} 様',
    '',
    'このたびは概算見積もりフォームよりお問い合わせいただき、誠にありがとうございます。',
    'いただいた内容をもとに、以下のとおりご案内いたします。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ お見積もり内容',
    '━━━━━━━━━━━━━━━━━━━━',
    '{{依頼内容}}',
    '　概算単価　{{単価}}／点（税抜）',
    '',
    '※表示の金額はすべて税抜です。ご請求時に消費税を加算いたします。',
    '※数量割引は月間50点以上のご依頼が対象です。',
    '　月間の点数が50点に満たない場合は、割引前の単価でのご案内となります。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ ご利用条件',
    '━━━━━━━━━━━━━━━━━━━━',
    '・初回契約料・基本料金はいただいておりません。ご依頼のない月に費用は発生しません。',
    boardQuoteTestLine_(),
    '・返送料は弊社負担です（弊社への発送時の送料はお客様負担となります）。',
    '・納期の目安：ご発送から返送まで1〜2週間程度',
    '　※点数や状況により前後いたします。ご依頼確定後にあらためてご案内いたします。',
    '',
    boardQuoteIntakeBlock_(),
    '',
    'ご不明な点やご希望条件のご相談がございましたら、お気軽にご返信ください。',
    '引き続きどうぞよろしくお願い申し上げます。'
  ].join('\n');
}

function boardQuoteTestLine_() {
  return '・テストのご依頼は、撮影のみの場合は10点以上、出品を含む場合は50点以上から承っております。';
}

/** ご依頼にあたって必ず伺う項目。返信からこの見出しを探して顧客タブへ取り込む。 */
/**
 * 見積もり回答（T1）に載せる、ご依頼の進め方。
 *
 * 以前はここに伺いたい情報を9項目並べ、**お客様の返信を読み取って**いた。
 * 書き方がまちまちで取りこぼしが起き、郵便番号のコロンが抜けていただけで
 * 案件が止まったこともある。依頼フォームで選んで入れていただく形に変えた。
 */
function boardQuoteIntakeBlock_() {
  return [
    '━━━━━━━━━━━━━━━━━━━━',
    '■ ご依頼の進め方',
    '━━━━━━━━━━━━━━━━━━━━',
    'ご依頼をご希望の場合は、下記のご依頼フォームよりお進みください。',
    '',
    '{{依頼フォームURL}}',
    '',
    '初回のみ、ご請求と商品の返送に必要な情報のご登録をお願いしております。',
    'フォームの案内に沿ってご入力いただけましたら、',
    '2〜3日以内にSquareより、カードのご登録と契約書へのご署名のご案内をお送りいたします。',
    '',
    'お手続きの完了後、同じフォームから発送先をご確認いただけます。',
    'ご発送後に運送業者と追跡番号をご入力いただいたところで、ご依頼の完了となります。',
    '',
    '次回以降は、前回と同じ内容をあらかじめお選びした状態で開きますので、',
    '点数とご発送のご連絡だけで承ります。',
    '',
    '※このURLはお客様専用です。お手数ですが、お手元に保存してお使いください。'
  ].join('\n');
}

function boardDefaultRemindPaymentBody_() {
  return [
    '{{会社名}}',
    '{{担当者名}} 様',
    '',
    'お世話になっております。ササゲパス運営事務局です。',
    '',
    '先日お送りしたご請求書について、',
    '決済情報のご登録と契約書へのご署名がまだ確認できておりません。',
    '',
    'お手続きが完了しませんと作業を開始できないため、',
    '恐れ入りますがご確認をお願いいたします。',
    'すでにお手続き済みの場合や、ご不明な点、',
    'ご都合が変わった場合などございましたら、本メールへのご返信にてお知らせください。',
    '',
    'どうぞよろしくお願い申し上げます。'
  ].join('\n');
}

function boardDefaultRemindShippingBody_() {
  return [
    '{{会社名}}',
    '{{担当者名}} 様',
    '',
    'お世話になっております。ササゲパス運営事務局です。',
    '',
    'ご発送のご準備はいかがでしょうか。',
    'すでにご発送済みの場合は、本メールへのご返信にて、',
    '送り状のお問い合わせ番号またはお控えの写真をお送りください。',
    '',
    'まだの場合もお急ぎいただく必要はございませんので、',
    'ご都合のよいタイミングでご発送ください。',
    '',
    'どうぞよろしくお願い申し上げます。'
  ].join('\n');
}

/**
 * お預かり完了（T7）の文面で、点数の差し込みを {{予定点数}} から {{点数}} に付け替える。
 *
 * {{予定点数}} はお客様のご申告のまま動かない。お預かりして数え直した結果と
 * 食い違ったまま「◯点お預かりいたしました」と送ってしまう。
 * **文面はお客様が書き換えているので、点数の差し込みだけを置き換える。**
 */
function boardMigrateReceivedCount_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  for (let c = 1; c < ids.length; c++) {
    if (String(ids[c] || '').trim() !== 'T7') continue;
    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    const body = String(cell.getValue() || '');
    if (body.indexOf('{{予定点数}}') < 0) return;
    cell.setValue(body.split('{{予定点数}}').join('{{点数}}'));
    boardLog_('移行', 'テンプレ T7 の点数を、実際にお預かりした点数に付け替えました');
    return;
  }
}

/**
 * 返送開始（T9）に、追跡状況の確認先を足す。
 *
 * 番号だけでは、お客様がどこで調べればよいのか分からない。
 * 業者が「その他」で確認先が無いときは、その行ごと消える。
 */
function boardMigrateTrackingUrl_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const NL = String.fromCharCode(10);
  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  for (let c = 1; c < ids.length; c++) {
    if (String(ids[c] || '').trim() !== 'T9') continue;
    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    const body = String(cell.getValue() || '');
    if (!body || body.indexOf('{{返送追跡URL}}') >= 0) return;

    const lines = body.split(NL);
    const at = lines.findIndex(function (l) { return l.indexOf('{{返送追跡番号}}') >= 0; });
    if (at < 0) return;

    lines[at] = '　追跡番号：{{返送追跡番号}}（{{返送運送業者}}）';
    lines.splice(at + 1, 0, '　追跡状況の確認：{{返送追跡URL}}');
    cell.setValue(lines.join(NL));
    boardLog_('移行', 'テンプレ T9 に追跡状況の確認先を足しました');
    return;
  }
}

/** 返送開始（T9）の「次回のご依頼について」。依頼フォームでお受けする形に合わせる。 */
function boardNextOrderBlock_() {
  return [
    '━━━━━━━━━━━━━━━━━━━━',
    '■ 次回のご依頼について',
    '━━━━━━━━━━━━━━━━━━━━',
    '次回からは、お客様専用のご依頼フォームからお送りください。',
    '',
    '{{依頼フォームURL}}',
    '',
    '・前回と同じ内容をあらかじめお選びした状態で開きます。',
    '　変更がなければ、点数をご入力いただくだけで承ります。',
    '・ご依頼予定数は、実際の点数が多少前後しても問題ございません。',
    '　作業内で複数回の数量点検を行っておりますのでご安心ください。',
    '・ご発送後は、運送業者と追跡番号を同じフォームにご入力ください。',
    '　そこまでで、ご依頼の完了となります。',
    '・お預かりの状況によって納期は変わりますので、弊社に到着・点検を経た時点で、',
    '　あらためて納期の目安をご案内いたします。',
    '',
    '　その他プランやご予定についても、お気軽にご相談ください。',
    ''
  ].join(String.fromCharCode(10));
}

/**
 * T9の「次回のご依頼について」を、依頼フォームの案内に差し替える。
 *
 * **メールで点数と発送予定日をお知らせいただく、という前の運用のままだった。**
 * 見出しの枠だけを入れ替えるので、前後に書き足された文章は残る。
 */
function boardMigrateNextOrderBlock_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  for (let c = 1; c < ids.length; c++) {
    if (String(ids[c] || '').trim() !== 'T9') continue;
    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    const body = String(cell.getValue() || '');
    if (!body || body.indexOf('{{依頼フォームURL}}') >= 0) return;

    const next = boardReplaceBlock_(body, '■ 次回のご依頼について', boardNextOrderBlock_());
    if (next === body) return;
    cell.setValue(next);
    boardLog_('移行', 'テンプレ T9 の「次回のご依頼について」を依頼フォームの案内に差し替えました');
    return;
  }
}

/**
 * 受付開始日の行を消す。**列ごと廃止したのに、文面には残っていた。**
 * T4は自動送信されるので、空欄のまま「受付開始日：」と送られてしまう。
 * 差し込みではなく素の文字なので、未入力の行を落とす仕組みでは消えない。
 */
function boardMigrateStartDateLines_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const NL = String.fromCharCode(10);
  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  let changed = 0;

  for (let c = 1; c < ids.length; c++) {
    const id = String(ids[c] || '').trim();
    if (!id) continue;
    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    const body = String(cell.getValue() || '');
    if (!body || body.indexOf('受付開始日') < 0) continue;

    const kept = body.split(NL).filter(function (line) { return line.indexOf('受付開始日') < 0; });
    cell.setValue(kept.join(NL));
    changed++;
    boardLog_('移行', 'テンプレ ' + id + ' から受付開始日の行を削除しました');
  }
  return changed;
}

/**
 * 発送の催促（T6）を、依頼フォームで追跡番号をいただく形に合わせる。
 * 送り状の写真をメールで送っていただく案内のままだった。
 */
function boardMigrateShipPrompt_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 2) return;

  const NL = String.fromCharCode(10);
  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, last).getValues()[0];
  for (let c = 1; c < ids.length; c++) {
    if (String(ids[c] || '').trim() !== 'T6') continue;
    const cell = sheet.getRange(BOARD_TEMPLATE_ROW.body, c + 1);
    const body = String(cell.getValue() || '');
    if (!body || body.indexOf('{{依頼フォームURL}}') >= 0) return;

    const block = [
      'すでにご発送済みの場合は、ご依頼フォームより運送業者と追跡番号をご入力ください。',
      '',
      '{{依頼フォームURL}}',
      '',
      'まだの場合もお急ぎいただく必要はございませんので、',
      'ご都合のよいタイミングでご発送ください。'
    ].join(NL);

    const lines = body.split(NL);
    const from = lines.findIndex(function (l) { return l.indexOf('すでにご発送済み') >= 0; });
    const to = lines.findIndex(function (l) { return l.indexOf('ご都合のよいタイミング') >= 0; });
    if (from < 0 || to < 0 || to < from) return;

    cell.setValue(lines.slice(0, from).concat(block.split(NL), lines.slice(to + 1)).join(NL));
    boardLog_('移行', 'テンプレ T6 を依頼フォームでの追跡番号のご入力に合わせました');
    return;
  }
}

function boardDefaultReceivedBody_() {
  return [
    '{{会社名}}',
    '{{担当者名}} 様',
    '',
    'お世話になっております。ササゲパス運営事務局です。',
    '',
    '本日、商品を{{点数}}点お預かりいたしました。',
    '{{納期予定}}を目安に作業を進め、完了次第あらためてご連絡いたします。',
    '',
    'どうぞよろしくお願い申し上げます。'
  ].join('\n');
}

/**
 * 返送開始のお知らせ。**この送信が月々のご請求の対象になる。**
 * 点数と追跡番号は画面で入力していただき、返送履歴にも残す。
 */
function boardDefaultUsageInvoiceBody_() {
  return [
    'ササゲパス運営事務局です。',
    '',
    '今月分のご利用料金をご請求申し上げます。',
    '明細は本請求書に記載のとおりです。',
    '',
    'ご登録いただいているカードより自動でお支払いいただきますので、',
    'お客様にてお手続きいただく必要はございません。',
    '',
    '内容にご不明な点や相違がございましたら、',
    'お手数ですが info@sasagepass.com までご連絡ください。',
    '',
    '今後ともどうぞよろしくお願いいたします。'
  ].join('\n');
}

function boardDefaultShipBackBody_() {
  return [
    '{{会社名}}',
    '{{担当者名}} 様',
    '',
    'お世話になっております。ササゲパス運営事務局です。',
    '',
    'お預かりしておりました商品の返送を開始いたしましたので、ご連絡いたします。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ 返送の内容',
    '━━━━━━━━━━━━━━━━━━━━',
    '　点　　数：{{返送点数}}点',
    '　追跡番号：{{返送追跡番号}}',
    '',
    '　ご依頼内容：',
    '{{依頼内容（料金なし）}}',
    '',
    '　{{メモ}}',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ ご請求について',
    '━━━━━━━━━━━━━━━━━━━━',
    '本月分のご請求は、月末にSquareより請求書をお送りいたします。',
    'ご登録いただいているカードより自動でお支払いいただきますので、',
    'お客様にてお手続きいただく必要はございません。',
    '',
    'お手元に届きましたら、内容をご確認いただけますと幸いです。',
    '不足や不備がございましたら、本メールへのご返信にてお知らせください。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ 次回のご依頼について',
    '━━━━━━━━━━━━━━━━━━━━',
    '次回からは、本メールへのご返信で下記の2点をお知らせいただくだけで承ります。',
    '',
    '　・ご依頼予定数　：　　　点',
    '　・ご発送予定日　：　　月　　日',
    '',
    'ご依頼内容（撮影・採寸・クリーニングなど）に変更がある場合のみ、',
    'あわせてご希望をお書き添えください。変更がなければご記入は不要です。',
    '',
    '・ご依頼予定数はおおよそで構いません。実際の点数が前後しても問題ございません。',
    '　2〜3回のご依頼にわたって調整いたしますので、そのままお送りください。',
    '・ご発送予定日も多少前後して構いません。',
    '　ただしお預かりの状況によって納期は変わりますので、ご連絡をいただいた時点で、',
    '　受付開始日と納期の目安をあらためてご案内いたします。',
    '',
    'お知らせいただき次第、発送先とスケジュールをご案内いたします。',
    'どうぞお気軽にご連絡ください。',
    '',
    '引き続きどうぞよろしくお願い申し上げます。'
  ].join('\n');
}

function boardDefaultDeliveryBody_() {
  return [
    '{{会社名}}',
    '{{担当者名}} 様',
    '',
    'お世話になっております。ササゲパス運営事務局です。',
    '',
    'お待たせいたしました。ご依頼いただきました作業が完了いたしました。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ 納品データ',
    '━━━━━━━━━━━━━━━━━━━━',
    '{{納品データ}}',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ 商品の返送について',
    '━━━━━━━━━━━━━━━━━━━━',
    '・初回のご依頼につきましては、納品データにご依頼内容との齟齬がないかを',
    '　ご確認いただき、ご返信をいただいてから返送を開始いたします。',
    '　お手数をおかけいたしますが、必ずご確認のうえご返信をお願いいたします。',
    '',
    '・2回目以降は、少しでも早くお手元にお戻しできるよう、',
    '　データの納品と同時に返送を開始いたします。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ データの保管期間について',
    '━━━━━━━━━━━━━━━━━━━━',
    '出品を伴わないご依頼の場合、共有ドライブでの保管期間は',
    '納品から1か月間とさせていただいております。',
    '期間内にお客様のお手元へも保存いただきますようお願いいたします。',
    '',
    '仕上がりについてのご要望がございましたら、いつでもご相談ください。',
    '',
    '引き続きどうぞよろしくお願い申し上げます。'
  ].join('\n');
}

function boardDefaultDoneBody_() {
  return [
    '{{会社名}}',
    '{{担当者名}} 様',
    '',
    'お世話になっております。ササゲパス運営事務局です。',
    '',
    '契約書へのご署名と決済情報のご登録を確認いたしました。',
    'ありがとうございます。',
    '',
    'これより、下記のご依頼フォームをお使いいただけます。',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '■ ご依頼フォーム',
    '━━━━━━━━━━━━━━━━━━━━',
    '{{依頼フォームURL}}',
    '',
    '・発送先のご案内も、こちらに表示しております。',
    '・ご発送後は、運送業者と追跡番号をこのフォームにご入力ください。',
    '　そこまでで、ご依頼の完了となります。',
    '・次回以降のご依頼も、このフォームからお送りいただけます。',
    '　前回と同じ内容をあらかじめお選びした状態で開きますので、',
    '　点数と発送予定のご入力だけで承ります。',
    '',
    '　納期の目安　：{{納期予定}}',
    '　※初回のみ、ストア情報登録のため、通常より大幅に納期をいただいております。',
    '',
    'このURLはお客様専用です。お手数ですが、お手元に保存してお使いください。',
    '',
    'どうぞよろしくお願い申し上げます。'
  ].join('\n');
}

// ------------------------------------------------------------
// フォーム回答の取り込み
// ------------------------------------------------------------

function boardImportResponses() {
  boardUseCurrentColumns_();
  const count = boardImportResponses_(SpreadsheetApp.getActiveSpreadsheet());
  SpreadsheetApp.getUi().alert(count > 0 ? count + ' 件の新しい回答を取り込みました。' : '新しい回答はありませんでした。');
}

function boardRebuild() {
  boardUseCurrentColumns_();
  const ui = SpreadsheetApp.getUi();
  const answer = ui.alert('顧客・案件を作り直す',
    '「案件ボード」と「顧客」の内容をすべて削除し、フォーム回答から作り直します。\n' +
    '手入力した受付開始日・納期予定・メモも消えます。よろしいですか？',
    ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return;

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  [BOARD_SHEET_CASES, BOARD_SHEET_CUSTOMERS].forEach(function (name) {
    const sheet = ss.getSheetByName(name);
    if (sheet && sheet.getLastRow() > 1) {
      sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getMaxColumns()).clear();
    }
  });
  const imported = boardImportResponses_(ss);
  try {
    boardRefreshCustomerNotes_(ss);
  } catch (err) {
    boardLog_('②エラー', 'お客様欄のメモ更新に失敗: ' + err.message);
  }
  boardLog_('作り直し', imported + ' 件を再取込しました');
  ui.alert(imported + ' 件を取り込み直しました。');
}

/** 見出し名 → 列番号（1始まり）。表記ゆれに備えて候補を順に探す。 */
function boardResolveSourceColumns_(sheet) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
  // 「お問い合わせ内容」と「問い合わせ内容」のような表記ゆれを吸収する
  const norm = headers.map(boardNormalizeHeader_);
  const map = {};
  Object.keys(BOARD_SOURCE_FIELDS).forEach(function (key) {
    const candidates = BOARD_SOURCE_FIELDS[key];
    for (let i = 0; i < candidates.length; i++) {
      const exact = headers.indexOf(candidates[i]);
      if (exact >= 0) { map[key] = exact; return; }
    }
    for (let i = 0; i < candidates.length; i++) {
      const want = boardNormalizeHeader_(candidates[i]);
      for (let c = 0; c < norm.length; c++) {
        if (!norm[c]) continue;
        if (norm[c] === want || norm[c].indexOf(want) >= 0 || want.indexOf(norm[c]) >= 0) {
          map[key] = c;
          return;
        }
      }
    }
    map[key] = -1;
  });
  return map;
}

/** 見出しの表記ゆれを揃える。丁寧語の接頭辞と記号・空白を落とす。 */
function boardNormalizeHeader_(text) {
  return String(text || '').trim()
    .replace(/[\s　・･、,／\/（）()]/g, '')
    .replace(/^[おご]/, '');
}

/**
 * 列がずれた状態で作られてしまった案件を取り除く。
 *
 * 列構成が古いまま取り込みが走ると、値が本来と違う列に入る。
 * その行は顧客とも結びつかず機能しないため、案件IDはあるのに
 * 顧客IDの列が顧客IDの形をしていない行を壊れた行とみなす。
 */
function boardRepairBrokenCases_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const width = Math.max(sheet.getLastColumn(), BOARD_CASE_HEADERS.length);
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues();
  const broken = [];

  rows.forEach(function (row, i) {
    const caseId = String(row[BOARD_COL.caseId - 1] || '').trim();
    if (!caseId) return;
    const customerId = String(row[BOARD_COL.customerId - 1] || '').trim();
    if (/^C\d+$/.test(customerId)) return;
    broken.push({ row: i + 2, caseId: caseId });
  });

  // 全部または大半が「壊れている」と出たときは、壊れているのは判定のほう。
  // 列の位置を取り違えたまま消すと、案件が丸ごと失われる
  if (broken.length > 0 && broken.length >= Math.ceil(rows.length / 2)) {
    boardLog_('整理', '案件 ' + broken.length + '/' + rows.length +
      ' 件が壊れていると判定されたため、削除を中止しました。列の構成を確認してください');
    return 0;
  }

  broken.slice().reverse().forEach(function (item) { sheet.deleteRow(item.row); });

  // ずれた値が右側の余った列に残っていれば取り除く。
  // ただし見出しの付いた列は消さない。並べ替えで右端に来ただけの本来の列を失うため
  for (let col = sheet.getLastColumn(); col > BOARD_CASE_HEADERS.length; col--) {
    if (String(sheet.getRange(1, col).getValue() || '').trim()) continue;
    sheet.deleteColumn(col);
  }

  if (broken.length > 0) {
    boardLog_('整理', '列がずれた案件 ' + broken.length + ' 件を削除しました（' +
      broken.map(function (b) { return b.caseId; }).join('、') + '）');
  }
  return broken.length;
}

/** 作業がどこまで進んだか。重複したメール履歴のうち、どれを残すかの判断に使う。 */
function boardMailProgress_(status) {
  // 読み込み時ではなく呼ばれた時に組み立てる。
  // トップレベルで他のファイルの定数を参照すると、読み込み順によっては
  // スクリプト全体が起動に失敗し、メニューごと出なくなる
  const order = [MAIL_STATUS_SKIP, MAIL_STATUS_PENDING, MAIL_STATUS_SENT];
  const index = order.indexOf(String(status || '').trim());
  return index < 0 ? 0 : index + 1;
}

/**
 * 重複したメール履歴を1件にまとめる。
 *
 * 案件が重複して取り込まれた際に、メール履歴の行も一緒に増えてしまった。
 * 同じお客様・同じ件名で、返信先のスレッドも同じものを重複とみなし、
 * いちばん作業が進んでいる行だけを残す。
 */
function boardDedupeMails_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_MAILS);
  if (!sheet || sheet.getLastRow() < 3) return 0;

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues();
  const best = {};
  const remove = [];

  const score = function (row) {
    const status = String(row[BOARD_MAIL_COL.status - 1] || '').trim();
    let value = boardMailProgress_(status);
    if (String(row[BOARD_MAIL_COL.finalText - 1] || '').trim()) value += 10;
    if (String(row[BOARD_MAIL_COL.instructions - 1] || '').trim()) value += 5;
    if (String(row[BOARD_MAIL_COL.responseType - 1] || '').trim()) value += 5;
    return value;
  };

  rows.forEach(function (row, i) {
    // メール1通ずつが1行なので、同じ通かどうかはメッセージIDで見る。
    // 顧客・件名・スレッドで見ると、同じスレッドに届いた別のメールまで
    // 重複とみなして消してしまい、次の新着チェックで作り直される堂々巡りになる
    const messageId = String(row[BOARD_MAIL_COL.messageId - 1] || '').trim();
    const key = messageId ? 'M\t' + messageId : [
      'K',
      String(row[BOARD_MAIL_COL.customerId - 1] || '').trim(),
      String(row[BOARD_MAIL_COL.subject - 1] || '').trim(),
      String(row[BOARD_MAIL_COL.threadId - 1] || '').trim()
    ].join('\t');
    if (key === 'K\t\t\t') return;

    const current = { row: i + 2, score: score(row) };
    const kept = best[key];
    if (!kept) { best[key] = current; return; }

    // 進み具合が同じなら、あとから作られた行を残す
    if (current.score >= kept.score) { remove.push(kept.row); best[key] = current; }
    else remove.push(current.row);
  });

  remove.sort(function (a, b) { return b - a; }).forEach(function (row) { sheet.deleteRow(row); });
  if (remove.length > 0) boardLog_('整理', '重複したメール履歴 ' + remove.length + ' 件を削除しました');
  return remove.length;
}

/** 手入力された値が入っている列。重複を消してよいかの判断に使う。 */
const BOARD_MANUAL_COLS = ['dueFrom', 'dueTo', 'qty',
  'invoiceId', 'invoiceSent', 'tracking', 'teamNote', 'memo'];

/**
 * 同じフォーム回答から作られた案件が重複していたら取り除く。
 * 手で入力した値が残っている行は消さず、ログに出して判断を委ねる。
 */
function boardDedupeCases_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastRow() < 3) return 0;

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  const seen = {};
  const removable = [];
  const kept = [];

  rows.forEach(function (row, i) {
    const source = String(row[BOARD_COL.sourceRow - 1] || '').trim();
    if (!source) return;
    if (!seen[source]) { seen[source] = true; return; }

    const hasManual = BOARD_MANUAL_COLS.some(function (key) {
      return String(row[BOARD_COL[key] - 1] || '').trim();
    });
    if (hasManual) kept.push(row[BOARD_COL.caseId - 1]);
    else removable.push(i + 2);
  });

  removable.sort(function (a, b) { return b - a; }).forEach(function (row) { sheet.deleteRow(row); });

  if (removable.length > 0) boardLog_('整理', '重複した案件 ' + removable.length + ' 件を削除しました');
  if (kept.length > 0) {
    boardLog_('整理', '重複しているが入力済みのため残した案件: ' + kept.join('、') + '（手動でご確認ください）');
  }
  return removable.length;
}

/**
 * 案件ボードの列構成が最新かどうかを確かめ、古ければ移行する。
 *
 * コードは列を番号で読み書きするため、シートが古い並びのまま処理すると
 * 別の列を読んでしまう。実際、取込済みの目印である「元回答行」を読み損ねて
 * 同じ回答を何度も取り込んでしまう不具合が起きた。
 */
function boardEnsureLayout_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet) return false;

  // 必要な見出しがすべて揃っていれば、並び順は自由でよい
  if (boardSyncColumns_(sheet)) return true;

  return boardWithLayoutLock_(function () {
    // 待っている間に相手が直し終えていることがある。もう一度確かめてから動く
    if (boardSyncColumns_(sheet)) return true;

    boardLog_('移行', '案件ボードの列構成が古いため移行します');
    boardMigrateCases_(ss);
    boardMigrateCustomers_(ss);
    if (boardSyncColumns_(sheet)) return true;

    // **中身のある案件ボードに、既定の並びの見出しを被せない。**
    // お客様が並べ替えた列の上に既定の順で名前を書くと、名前と中身が総取り替えになり、
    // 以降の処理がすべて別の列を読み書きする。実際にそれで案件ボードが壊れた。
    if (sheet.getLastRow() > 1) {
      boardLog_('移行',
        '案件ボードの見出しをそろえられませんでした。中身があるため、既定の並びでの上書きは行いません。' +
        '不足している見出し: ' + boardMissingCaseHeaders_(sheet).join('、'));
      return false;
    }

    sheet.getRange(1, 1, 1, BOARD_CASE_HEADERS.length).setValues([BOARD_CASE_HEADERS]);
    const ok = boardSyncColumns_(sheet);
    if (!ok) boardLog_('移行', '列構成を合わせられませんでした。初期セットアップを実行してください');
    return ok;
  }) === true;
}

/**
 * 列を足す前の案件に、あとから足した欄を埋め直す。**一度きり。空欄だけ。**
 *
 * 　追跡番号　　← お客様から届いた発送のお知らせメール
 * 　運送業者　　← 同じメールに書かれた業者名
 * 　発送完了日　← その追跡番号が書かれた受信メールの日時
 * 　お預かり点数 ← 「◯点お預かりいたしました」と送ったメールの数
 *
 * **推測で埋めない。** 根拠が見つからないものは空のまま残し、
 * 何を埋められなかったのかを記録に出す。金額に関わるため、
 * それらしい値を入れるより、空で分かるほうがよい。
 */
function boardBackfillPastCases_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const rows = sheet.getLastRow() - 1;
  const values = sheet.getRange(2, 1, rows, BOARD_CASE_HEADERS.length).getValues();
  const mails = boardMailsByCustomer_(ss);
  const notices = boardShipNoticesByCase_(values, mails);

  const filled = [];
  const left = [];

  values.forEach(function (row, i) {
    const caseId = String(row[BOARD_COL.caseId - 1] || '').trim();
    if (!caseId) return;
    if (String(row[BOARD_COL.status - 1] || '').trim() === BOARD_STATUS_CLOSED) return;
    const customerId = String(row[BOARD_COL.customerId - 1] || '').trim();
    const missing = [];

    // **2件目以降のご依頼には当てない。** どの便のお知らせか決められない
    const onlyCase = boardCountCasesOf_(values, customerId) === 1;

    const notice = notices[caseId] || {};

    // 追跡番号は、お客様が書いてくださったときだけ分かる
    if (!String(row[BOARD_COL.tracking - 1] || '').trim()) {
      if (notice.tracking) {
        // 12桁の数字をそのまま入れると 1.23E+11 になる。文字として入れる
        sheet.getRange(i + 2, BOARD_COL.tracking).setNumberFormat('@').setValue(notice.tracking);
        row[BOARD_COL.tracking - 1] = notice.tracking;
        filled.push(caseId + ' 追跡番号 ' + notice.tracking);
      } else {
        missing.push('追跡番号');
      }
    }

    // 業者が分からないと、追跡ページへのリンクにできない
    if (!String(row[BOARD_COL.carrier - 1] || '').trim()) {
      const carrier = notice.carrier ||
        boardCarrierFromMails_(mails[customerId], row[BOARD_COL.tracking - 1]) ||
        boardCarrierOfCustomer_(mails[customerId]);
      if (carrier) {
        sheet.getRange(i + 2, BOARD_COL.carrier).setValue(carrier);
        row[BOARD_COL.carrier - 1] = carrier;
        filled.push(caseId + ' 運送業者 ' + carrier);
      } else {
        missing.push('運送業者');
      }
    }

    if (!row[BOARD_COL.shippedAt - 1]) {
      const at = notice.date ||
        boardShippedAtFromMails_(mails[customerId], row[BOARD_COL.tracking - 1]);
      if (at) {
        sheet.getRange(i + 2, BOARD_COL.shippedAt).setValue(at);
        row[BOARD_COL.shippedAt - 1] = at;
        filled.push(caseId + ' 発送完了日 ' + boardFormatDate_(at));
      } else {
        missing.push('発送完了日');
      }
    }

    // 前のご依頼の点数を持ってきてしまうので、ここも1件目だけ。
    // 実際にA005-2へA005の10点が入ったことがある
    if (!row[BOARD_COL.receivedQty - 1] && onlyCase) {
      const qty = boardReceivedQtyFromMails_(mails[customerId], row[BOARD_COL.dueFrom - 1]);
      if (qty) {
        sheet.getRange(i + 2, BOARD_COL.receivedQty).setValue(qty);
        filled.push(caseId + ' お預かり点数 ' + qty);
      } else {
        missing.push('お預かり点数');
      }
    } else if (!row[BOARD_COL.receivedQty - 1]) {
      missing.push('お預かり点数（2件目以降のため当てられません）');
    }

    if (missing.length > 0) left.push(caseId + '（' + missing.join('・') + '）');
  });

  const wrong = boardClearBorrowedQty_(ss, sheet, values);
  if (wrong.length > 0) {
    boardLog_('移行', '前のご依頼から取り違えていたお預かり点数を消しました: ' + wrong.join('／'));
  }

  if (filled.length > 0) {
    boardLog_('移行', '過去の案件を埋めました: ' + filled.join('／'));
    // 書式を整えたあとに埋めているので、リンクはここで付け直す
    boardRefreshTrackingLinks_(ss);
  }
  if (left.length > 0) {
    boardLog_('移行', '根拠が見つからず空のままにした欄: ' + left.join('、') +
      '　手で入れていただくか、そのままで構いません');
  }
  return filled.length;
}

/**
 * 日付らしきものを数にする。**instanceof には頼らない。**
 * シートから来る値と、こちらで作った値とで別物として扱われることがある。
 */
function boardTimeOf_(value) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return isNaN(time) ? 0 : time;
}

/**
 * 返送のお知らせを送ったのに、返送履歴に記録が無い案件を戻す。
 *
 * **請求の台帳に載らなければ、請求されない。** メールはお客様に届いているのに、
 * 記録だけが無い状態はいちばん危ない。実際、版の復元で1件消えた。
 * 送信済みの文面から点数と追跡番号を読み、案件の返送点数と合うものだけ戻す。
 */
function boardRestoreShipments_(ss) {
  const mails = ss.getSheetByName(BOARD_SHEET_MAILS);
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!mails || !cases || mails.getLastRow() < 2 || cases.getLastRow() < 2) return 0;

  const type = boardFindResponseType_('T9');
  if (!type) return 0;

  const known = boardKnownShipmentKeys_(ss);
  const rows = cases.getRange(2, 1, cases.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  const restored = [];

  mails.getRange(2, 1, mails.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues()
    .forEach(function (mail) {
      if (String(mail[BOARD_MAIL_COL.responseType - 1] || '').trim() !== type.name) return;
      const body = String(mail[BOARD_MAIL_COL.finalText - 1] || '');
      if (!body) return;

      const messageId = String(mail[BOARD_MAIL_COL.messageId - 1] || '').trim();
      if (messageId && known.byMessage[messageId]) return;

      const qty = boardCountFromShipBody_(body);
      const tracking = boardTrackingFromBody_(body);
      if (!qty) return;

      const customerId = String(mail[BOARD_MAIL_COL.customerId - 1] || '').trim();
      // **点数が一致する案件だけ。** どの依頼の返送か決められないものは触らない
      const hits = rows.filter(function (row, i) {
        row.__index = i;
        if (String(row[BOARD_COL.customerId - 1] || '').trim() !== customerId) return false;
        return Number(boardExtractCount_(row[BOARD_COL.shippedQty - 1])) === qty;
      });
      if (hits.length !== 1) return;

      const caseId = String(hits[0][BOARD_COL.caseId - 1] || '').trim();
      if (known.byCaseQty[caseId + '/' + qty]) return;

      const added = boardRecordShipment_(ss, hits[0].__index + 2,
        { shipQty: qty, shipTracking: tracking },
        {
          messageId: messageId,
          subject: mail[BOARD_MAIL_COL.subject - 1],
          body: body,
          threadId: mail[BOARD_MAIL_COL.threadId - 1],
          date: mail[BOARD_MAIL_COL.sentAt - 1] || mail[BOARD_MAIL_COL.date - 1]
        });
      if (!added) return;

      // 返送まで終わっている案件は、ステータスもそろえる
      const status = String(hits[0][BOARD_COL.status - 1] || '').trim();
      if (status !== BOARD_STATUS_DONE && status !== BOARD_STATUS_CLOSED) {
        cases.getRange(hits[0].__index + 2, BOARD_COL.status).setValue(BOARD_STATUS_DONE);
        boardSetTodoFormula_(cases, hits[0].__index + 2);
      }
      restored.push(caseId + '（' + qty + '点）');
    });

  if (restored.length > 0) {
    boardLog_('返送', '返送履歴から抜けていた記録を戻しました: ' + restored.join('、') +
      '　請求の対象に入ります');
    boardRefreshUnbilled_(ss);
  }
  return restored.length;
}

/** すでに返送履歴にある記録の目印。二重に作らないために使う。 */
function boardKnownShipmentKeys_(ss) {
  const out = { byMessage: {}, byCaseQty: {} };
  const sheet = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (!sheet || sheet.getLastRow() < 2) return out;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_SHIPMENT_HEADERS.length).getValues()
    .forEach(function (row) {
      const id = String(row[BOARD_SHIPMENT_COL.messageId - 1] || '').trim();
      if (id) out.byMessage[id] = true;
      const caseId = String(row[BOARD_SHIPMENT_COL.caseId - 1] || '').trim();
      const qty = boardExtractCount_(row[BOARD_SHIPMENT_COL.qty - 1]);
      if (caseId && qty !== '') out.byCaseQty[caseId + '/' + Number(qty)] = true;
    });
  return out;
}

/** 返送のお知らせの本文から、返送した点数を読む。 */
function boardCountFromShipBody_(body) {
  const hit = String(body || '').match(/点[\s　]*数[\s　]*[:：][\s　]*([0-9]+)/);
  return hit ? Number(hit[1]) : 0;
}

/** 同じお客様の案件が、いくつあるか（見送りは数えない）。 */
function boardCountCasesOf_(values, customerId) {
  let count = 0;
  values.forEach(function (row) {
    if (!String(row[BOARD_COL.caseId - 1] || '').trim()) return;
    if (String(row[BOARD_COL.customerId - 1] || '').trim() !== customerId) return;
    if (String(row[BOARD_COL.status - 1] || '').trim() === BOARD_STATUS_CLOSED) return;
    count++;
  });
  return count;
}

/**
 * 前のご依頼の点数が紛れ込んだ「お預かり点数」を消す。
 *
 * 埋め戻しがメールから拾うとき、どの便のお預かりか決められず、
 * 2件目のご依頼に1件目の点数を入れてしまった（A005-2 に A005 の10点）。
 * **同じお客様の別の案件の返送点数と一致し、自分の返送点数とは違う**ものだけ消す。
 */
function boardClearBorrowedQty_(ss, sheet, values) {
  const cleared = [];
  values.forEach(function (row, i) {
    const caseId = String(row[BOARD_COL.caseId - 1] || '').trim();
    const customerId = String(row[BOARD_COL.customerId - 1] || '').trim();
    const mine = boardExtractCount_(row[BOARD_COL.receivedQty - 1]);
    if (!caseId || !customerId || mine === '') return;

    const own = boardExtractCount_(row[BOARD_COL.shippedQty - 1]);
    if (own === '' || Number(own) === Number(mine)) return;   // 自分の返送点数と同じなら正しい

    const borrowed = values.some(function (other) {
      if (other === row) return false;
      if (String(other[BOARD_COL.customerId - 1] || '').trim() !== customerId) return false;
      const theirs = boardExtractCount_(other[BOARD_COL.shippedQty - 1]);
      return theirs !== '' && Number(theirs) === Number(mine);
    });
    if (!borrowed) return;

    sheet.getRange(i + 2, BOARD_COL.receivedQty).setValue('');
    cleared.push(caseId + ' お預かり点数 ' + mine);
  });
  return cleared;
}

/**
 * 顧客タブの「年間予定数」を、フォーム回答から埋め戻す。**空欄だけ。**
 *
 * 見積もりフォームでは前から伺っていたのに、顧客タブに置き場が無く、
 * 回答シートの中に埋もれたままだった。案件の「元回答行」をたどって拾う。
 * **片づけた案件も見る。** 見送りになったお客様の回答もそこにあるため。
 */
function boardBackfillYearly_(ss) {
  const customers = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  const source = ss.getSheetByName(BOARD_SOURCE_SHEET);
  if (!customers || !source || customers.getLastRow() < 2 || source.getLastRow() < 2) return 0;

  const col = boardResolveSourceColumns_(source);
  if (col.yearly < 0) return 0;   // 回答シートに年間予定数の列が無ければ何もしない

  const answers = source.getRange(2, 1, source.getLastRow() - 1, source.getLastColumn()).getValues();

  // 顧客IDごとに、いちばん古い回答から年間予定数を拾う
  const found = {};
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  const rows = (cases && cases.getLastRow() > 1
    ? cases.getRange(2, 1, cases.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues()
    : []).concat(boardArchivedCaseRows_(ss));

  rows.forEach(function (row) {
    const customerId = String(row[BOARD_COL.customerId - 1] || '').trim();
    const at = Number(row[BOARD_COL.sourceRow - 1] || 0);
    if (!customerId || at < 2 || at > answers.length + 1) return;
    const value = answers[at - 2][col.yearly];
    if (value === '' || value === null || value === undefined) return;
    if (found[customerId] && found[customerId].at <= at) return;
    found[customerId] = { at: at, value: value };
  });

  // **元回答行が無い案件もある。** そのときはメールアドレスで引き当てる
  const byMail = {};
  if (col.email >= 0) {
    answers.forEach(function (answer, i) {
      const mail = String(answer[col.email] || '').trim().toLowerCase();
      const value = answer[col.yearly];
      if (!mail || value === '' || value === null || value === undefined) return;
      if (byMail[mail] && byMail[mail].at <= i + 2) return;
      byMail[mail] = { at: i + 2, value: value };
    });
  }

  const filled = [];
  const rowsOfCustomers = customers.getRange(2, 1, customers.getLastRow() - 1, BOARD_CUSTOMER_HEADERS.length).getValues();

  rowsOfCustomers.forEach(function (row, i) {
    const id = String(row[BOARD_CUSTOMER_COL.id - 1] || '').trim();
    if (!id) return;
    if (String(row[BOARD_CUSTOMER_COL.yearly - 1] || '').trim()) return;   // 手で入れた値は触らない

    const mail = String(row[BOARD_CUSTOMER_COL.email - 1] || '').trim().toLowerCase();
    const hit = found[id] || byMail[mail];
    if (!hit) return;

    customers.getRange(i + 2, BOARD_CUSTOMER_COL.yearly).setValue(hit.value);
    filled.push(id + ' ' + hit.value);
  });

  if (filled.length > 0) {
    boardLog_('移行', '顧客タブの年間予定数を埋めました: ' + filled.join('／'));
  }
  return filled.length;
}

/** お客様ごとのメールを、古い順に並べて返す。 */
function boardMailsByCustomer_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_MAILS);
  const out = {};
  if (!sheet || sheet.getLastRow() < 2) return out;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues()
    .forEach(function (row) {
      const id = String(row[BOARD_MAIL_COL.customerId - 1] || '').trim();
      if (!id) return;
      if (!out[id]) out[id] = [];
      out[id].push({
        date: row[BOARD_MAIL_COL.date - 1],
        subject: String(row[BOARD_MAIL_COL.subject - 1] || ''),
        received: String(row[BOARD_MAIL_COL.summary - 1] || ''),
        sent: String(row[BOARD_MAIL_COL.finalText - 1] || '')
      });
    });
  Object.keys(out).forEach(function (id) {
    out[id].sort(function (a, b) { return (a.date || 0) - (b.date || 0); });
  });
  return out;
}

/** 業者名の手がかり。メールの書き方はお客様ごとに違う。 */
const BOARD_CARRIER_HINTS = [
  { name: 'ヤマト運輸', words: ['ヤマト', 'やまと', 'クロネコ', 'くろねこ', '宅急便', 'kuronekoyamato'] },
  { name: '佐川急便', words: ['佐川', 'さがわ', '飛脚', 'sagawa'] },
  { name: '日本郵便', words: ['日本郵便', 'ゆうパック', 'ゆうパケット', 'レターパック', '郵便局', 'クリックポスト', 'japanpost'] },
  { name: '日本通運', words: ['日本通運', '日通', 'ニットツウ', 'アロー便', 'ペリカン便', 'nittsu', 'nipponexpress'] }
];

/**
 * 発送のお知らせを、案件ごとに割り当てる。
 *
 * **お知らせの数と、そのお客様の案件の数が同じときだけ**、古い順に前の依頼から当てる。
 * 数が合わないときは当てず、理由を記録に出す。どれがどの便か決められないまま
 * 入れると、請求月まで間違える。
 */
function boardShipNoticesByCase_(values, mails) {
  const byCustomer = {};
  values.forEach(function (row) {
    const caseId = String(row[BOARD_COL.caseId - 1] || '').trim();
    const customerId = String(row[BOARD_COL.customerId - 1] || '').trim();
    if (!caseId || !customerId) return;
    if (String(row[BOARD_COL.status - 1] || '').trim() === BOARD_STATUS_CLOSED) return;
    const parts = boardCaseIdParts_(caseId);
    if (!byCustomer[customerId]) byCustomer[customerId] = [];
    byCustomer[customerId].push({
      caseId: caseId,
      rank: parts.number * 1000 + parts.branch,
      // 埋めたい欄が残っているか。そろっている案件のために記録を汚さない
      needs: !row[BOARD_COL.shippedAt - 1] ||
        !String(row[BOARD_COL.tracking - 1] || '').trim() ||
        !String(row[BOARD_COL.carrier - 1] || '').trim()
    });
  });

  const out = {};
  Object.keys(byCustomer).forEach(function (customerId) {
    const cases = byCustomer[customerId].sort(function (a, b) { return a.rank - b.rank; });
    if (!cases.some(function (c) { return c.needs; })) return;

    const notices = boardShipNoticesFromMails_(mails[customerId]);
    if (notices.length === 0) return;

    if (notices.length !== cases.length) {
      boardLog_('移行', customerId + '：発送のお知らせ ' + notices.length + ' 件に対して案件が ' +
        cases.length + ' 件あり、どれがどの便か決められないため当てませんでした');
      return;
    }
    // 古いお知らせを、古いご依頼から順に当てる
    cases.forEach(function (c, i) { out[c.caseId] = notices[i]; });
  });
  return out;
}

/** 発送のお知らせだと分かる言葉。**すべて済んだ形。**「発送します」は予定なので数えない。 */
const BOARD_SHIP_WORDS =
  /(発送しました|発送いたしました|発送済|発送完了|送りました|送付しました|お送りしました|配送番号|追跡番号|伝票番号|お問い?合わせ番号)/;

/**
 * お客様から届いたメールのうち、発送のお知らせを古い順に並べる。
 *
 * **追跡番号が無くても、お知らせはお知らせ。** 実際、過去のご依頼は
 * 「本日10点発送いたしました」「送りました」だけで番号がなかった。
 * 番号は書いてあれば一緒に読む。
 */
function boardShipNoticesFromMails_(mails) {
  const out = [];
  (mails || []).forEach(function (mail) {
    const subject = String(mail.subject || '');
    const own = boardOwnWords_(mail.received);
    // 返信の件名には元のやり取りの言葉が残る。件名で数えるのは返信でない1通だけ
    const bySubject = !/^\s*(re|fwd|fw)\s*[:：]/i.test(subject) && BOARD_SHIP_WORDS.test(subject);
    if (!BOARD_SHIP_WORDS.test(own) && !bySubject) return;
    out.push({
      tracking: boardTrackingFromInbound_(own),
      carrier: boardCarrierFromText_(own + ' ' + subject),
      date: mail.date
    });
  });
  return out;
}

/**
 * 受信メールのうち、**お客様がご自身で書いた部分だけ**を返す。
 *
 * 引用でぶら下がったこちらの文面にも「追跡番号」「発送しました」が出てくる。
 * そこまで数えると、ただの返信が発送のお知らせに化けてしまう。
 */
function boardOwnWords_(body) {
  const text = String(body || '');
  const marks = [
    text.search(/\n[^\n]{0,80}<[^>\n]+@[^>\n]+>[^\n]{0,10}[:：]\s*$/m),
    text.search(/\n>/),
    text.search(/\n[^\n]{0,80}wrote:\s*$/m)
  ].filter(function (at) { return at >= 0; });
  return marks.length ? text.slice(0, Math.min.apply(null, marks)) : text;
}

/**
 * そのお客様がいつも使っている運送業者。
 *
 * お知らせの1通に業者名が無くても、やり取りのどこかに書かれていることがある。
 * 実際「前回同様ヤマト宅急便にて」とだけ書かれていた。
 * **2社以上出てきたら決めない。** 別の会社の追跡ページへ飛ばすほうが害が大きい。
 */
function boardCarrierOfCustomer_(mails) {
  const text = (mails || []).map(function (mail) {
    return boardOwnWords_(mail.received) + ' ' + String(mail.subject || '');
  }).join(' ');
  return boardCarrierFromText_(text);
}

/**
 * 受信メールの本文から、お客様の荷物の追跡番号を読む。
 *
 * **数字なら何でも拾う、はしない。** 電話番号や注文番号を追跡番号にしてしまうと、
 * 発送完了日＝請求月の判定まで狂う。「追跡番号」などの言葉のそばにある数字か、
 * 言葉が無いときは12〜13桁で0から始まらない数字だけを見る。
 */
function boardTrackingFromInbound_(body) {
  const text = String(body || '');
  const named = text.match(/(?:追跡|伝票|送り状|お問い?合わせ)[^0-9\n]{0,10}番?号?[^0-9\n]{0,6}([0-9][0-9- 　]{9,})/);
  if (named) {
    const digits = named[1].replace(/[^0-9]/g, '');
    if (digits.length >= 10 && digits.length <= 13) return digits;
  }

  const loose = text.match(/(?:^|[^0-9])([1-9](?:[0-9]|[- ](?=[0-9])){11,14})(?![0-9])/);
  if (loose) {
    const digits = loose[1].replace(/[^0-9]/g, '');
    if (digits.length === 12 || digits.length === 13) return digits;
  }
  return '';
}

/** その追跡番号が書かれた受信メールから、運送業者を読む。 */
function boardCarrierFromMails_(mails, tracking) {
  const wanted = String(tracking || '').replace(/[^0-9]/g, '');
  if (!wanted || wanted.length < 8 || !mails) return '';
  for (let i = 0; i < mails.length; i++) {
    const text = mails[i].received + ' ' + mails[i].subject;
    if (text.replace(/[^0-9]/g, '').indexOf(wanted) < 0) continue;
    const carrier = boardCarrierFromText_(text);
    if (carrier) return carrier;
  }
  return '';
}

/** 文面から運送業者を見分ける。分からなければ空。**当て推量はしない。** */
function boardCarrierFromText_(text) {
  const hay = String(text || '').toLowerCase();
  const hits = BOARD_CARRIER_HINTS.filter(function (c) {
    return c.words.some(function (w) { return hay.indexOf(w.toLowerCase()) >= 0; });
  });
  return hits.length === 1 ? hits[0].name : '';
}

/**
 * 追跡番号が書かれた受信メールの日時を、発送完了日とみなす。
 * 番号は区切りの入れ方がまちまちなので、数字だけにして比べる。
 */
function boardShippedAtFromMails_(mails, tracking) {
  const wanted = String(tracking || '').replace(/[^0-9]/g, '');
  if (!wanted || wanted.length < 8 || !mails) return null;
  for (let i = 0; i < mails.length; i++) {
    const hay = (mails[i].received + ' ' + mails[i].subject).replace(/[^0-9]/g, '');
    if (hay.indexOf(wanted) >= 0 && mails[i].date) return mails[i].date;
  }
  return null;
}

/**
 * 「◯点お預かりいたしました」と送ったメールから点数を拾う。
 * 便を分けてお預かりしたときは「合計で◯点」と書いているので、そちらを優先する。
 * 納期予定より後のメールは、次のご依頼のものなので見ない。
 */
function boardReceivedQtyFromMails_(mails, dueFrom) {
  if (!mails) return 0;
  const limit = boardTimeOf_(dueFrom);
  let found = 0;
  mails.forEach(function (mail) {
    if (!mail.sent) return;
    const at = boardTimeOf_(mail.date);
    if (limit && at && at > limit) return;
    const total = mail.sent.match(/合計で\s*([0-9]+)\s*点/);
    const one = mail.sent.match(/([0-9]+)\s*点お預かり/);
    if (total) found = Number(total[1]);
    else if (one) found = Number(one[1]);
  });
  return found;
}

/**
 * 顧客タブの「単価調整」「固定調整」から、数でないものを取り除く。
 *
 * 列を足したときのずれで、カード登録の文字や日付が紛れ込んでいた。
 * 日付は数として扱われるため、請求見込みに 46,280 のような額が乗っていた。
 * **調整額は必ず数。** 数でないものは、入っていること自体が誤り。
 */
function boardRepairCustomerAdjust_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const range = sheet.getRange(2, BOARD_CUSTOMER_COL.priceAdjust, sheet.getLastRow() - 1, 2);
  const values = range.getValues();
  const removed = [];

  const next = values.map(function (row, i) {
    return row.map(function (value, c) {
      if (value === '' || value === null) return value;
      if (typeof value === 'number') return value;   // 本物の調整額
      removed.push((c === 0 ? '単価調整' : '固定調整') + ' 行' + (i + 2) + ': ' +
        String(value).slice(0, 20));
      return '';
    });
  });

  if (removed.length === 0) return 0;
  range.setValues(next);
  boardLog_('移行', '顧客タブの割引・割増から、数でない値を ' + removed.length +
    ' 件取り除きました（' + removed.slice(0, 4).join('／') + (removed.length > 4 ? ' ほか' : '') + '）');
  return removed.length;
}

/** そろっていない見出しの名前。何が足りないのか分からないと直せない。 */
function boardMissingCaseHeaders_(sheet) {
  const headers = sheet.getLastColumn() > 0
    ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map(function (h) { return String(h || '').trim(); })
    : [];
  return BOARD_CASE_HEADERS.filter(function (name) { return headers.indexOf(name) < 0; });
}

/** 列を付け替えている最中か。入れ子で鍵を二重に取らないための目印。 */
let BOARD_LAYOUT_LOCKED = false;

/**
 * 列の付け替えを、一度にひとつだけ通す。
 *
 * **10分ごとの取込と初期セットアップが同じ瞬間に重なることがある。**
 * 実際に同じ移行が3つ同時に走り、単価調整・固定調整・請求見込みが
 * 何本も足された。鍵を取れなければ、直しているのは他方なので何もしない。
 */
function boardWithLayoutLock_(fn) {
  if (BOARD_LAYOUT_LOCKED) return fn();   // 同じ実行の中の入れ子。鍵はもう持っている

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(60 * 1000);
  } catch (err) {
    boardLog_('移行', '他の処理が列を直している最中のため、今回は見送りました');
    return null;
  }

  BOARD_LAYOUT_LOCKED = true;
  try {
    return fn();
  } finally {
    BOARD_LAYOUT_LOCKED = false;
    lock.releaseLock();
  }
}

/** 既定の並び順から「見出し名 → 設定キー」の対応を作る。 */
const BOARD_COL_KEY_BY_HEADER = (function () {
  const map = {};
  Object.keys(BOARD_COL).forEach(function (key) {
    map[BOARD_CASE_HEADERS[BOARD_COL[key] - 1]] = key;
  });
  return map;
})();

const BOARD_CUSTOMER_KEY_BY_HEADER = (function () {
  const map = {};
  Object.keys(BOARD_CUSTOMER_COL).forEach(function (key) {
    map[BOARD_CUSTOMER_HEADERS[BOARD_CUSTOMER_COL[key] - 1]] = key;
  });
  return map;
})();

/**
 * シートの見出しを読み、列番号の対応を実際の並びに合わせる。
 *
 * これにより、案件ボードの列を手で並べ替えても動く。
 * 見出しが1つでも欠けていれば false を返し、移行処理に任せる。
 */
function boardSyncColumns_(sheet) {
  if (!sheet || sheet.getLastColumn() < 1) return false;
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });

  const found = {};
  BOARD_CASE_HEADERS.forEach(function (name) {
    const index = headers.indexOf(name);
    if (index >= 0) found[BOARD_COL_KEY_BY_HEADER[name]] = index + 1;
  });

  if (Object.keys(found).length !== BOARD_CASE_HEADERS.length) return false;
  Object.keys(found).forEach(function (key) { BOARD_COL[key] = found[key]; });
  return true;
}

function boardImportResponses_(ss) {
  if (!boardEnsureLayout_(ss)) return 0;

  const source = ss.getSheetByName(BOARD_SOURCE_SHEET);
  if (!source || source.getLastRow() < 2) return 0;

  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  const customers = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  if (!cases || !customers) return 0;

  const col = boardResolveSourceColumns_(source);
  if (col.email < 0) {
    throw new Error('Responses シートに「メールアドレス」の列が見つかりません。見出し行をご確認ください。');
  }

  const imported = {};
  if (cases.getLastRow() > 1) {
    cases.getRange(2, BOARD_COL.sourceRow, cases.getLastRow() - 1, 1).getValues().forEach(function (row) {
      if (row[0]) imported[String(row[0])] = true;
    });
  }
  // **片づけた案件も「取り込み済み」。** ここを見落とすと、片づけたそばから
  // 同じ回答がもう一度案件になって戻ってくる
  boardArchivedCaseRows_(ss).forEach(function (row) {
    const at = row[BOARD_COL.sourceRow - 1];
    if (at) imported[String(at)] = true;
  });

  const rows = source.getRange(2, 1, source.getLastRow() - 1, source.getLastColumn()).getValues();
  let added = 0;

  for (let i = 0; i < rows.length; i++) {
    const sourceRow = i + 2;
    if (imported[String(sourceRow)]) continue;

    const r = rows[i];
    const pick = function (key) { return col[key] >= 0 ? r[col[key]] : ''; };
    const email = String(pick('email') || '').trim();
    if (!boardIsEmail_(email)) continue;

    const company = String(pick('company') || '').trim();
    const name = String(pick('name') || '').trim();
    const detail = String(pick('detail') || '').trim();

    const customerId = boardUpsertCustomer_(customers, {
      company: company,
      name: name,
      email: email,
      tel: String(pick('tel') || '').trim(),
      detail: detail,
      monthly: pick('monthly'),
      yearly: pick('yearly'),
      unitPrice: pick('unitPrice'),
      date: pick('date')
    });

    // 顧客IDが決まらなかったときは、案件も作らない。
    // 空の顧客IDで案件を作ると、どのお客様のものか分からなくなる
    if (!customerId) continue;

    // **月間予定数は依頼内容に混ぜない。** ご依頼ごとの中身ではなく、
    // お客様の予定。顧客タブで持っていれば足りる
    const created = boardAppendCase_(ss, {
      customerId: customerId,
      status: '問合せ',
      values: {
        customer: company || name,
        detail: detail,
        formInquiry: boardTrimInquiry_(pick('inquiry')),
        unitPrice: pick('unitPrice'),
        lastContact: pick('date'),
        sourceRow: sourceRow
      }
    });
    if (!created) return;
    const caseRow = created.row;

    // フォームに回答があった時点で「対応を選ぶ」の一覧にも載せる。
    // お客様からメールが届くまで待っていると、初回の返信が漏れるため。
    mailAppendHistory_(ss, {
      // 記録した時刻ではなく、フォームが送信された日時を入れる。
      // 記録時刻にすると、あとから読み込んだ回答が最新のメールより新しく見えてしまう
      date: boardParseDate_(pick('date')) || pick('date') || new Date(),
      customerId: customerId,
      from: email,
      subject: boardInquirySubject_(detail),
      summary: boardFormatInquiry_(pick, detail),
      aiFirst: '',
      finalText: '',
      status: MAIL_STATUS_PENDING,
      threadId: ''
    });
    added++;
  }

  added += boardBackfillInquiryMails_(ss, source, col);
  if (added > 0) boardLog_('取込', added + ' 件の回答を取り込みました');
  return added;
}

/**
 * 「問合せ」のまま対応リストに載っていない案件を拾い直す。
 * フォーム回答を対応リストへ載せる前に取り込んだ案件が、
 * 一覧に出てこないままになるのを防ぐ。
 */
function boardBackfillInquiryMails_(ss, source, col) {
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  const mails = ss.getSheetByName(BOARD_SHEET_MAILS);
  if (!cases || !mails || cases.getLastRow() < 2) return 0;

  const listed = {};
  if (mails.getLastRow() > 1) {
    mails.getRange(2, 1, mails.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues()
      .forEach(function (row) {
        const id = String(row[BOARD_MAIL_COL.customerId - 1] || '').trim();
        if (id) listed[id] = true;
      });
  }

  const rows = cases.getRange(2, 1, cases.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  let added = 0;

  rows.forEach(function (row) {
    if (String(row[BOARD_COL.status - 1] || '').trim() !== '問合せ') return;
    const customerId = String(row[BOARD_COL.customerId - 1] || '').trim();
    if (!customerId || listed[customerId]) return;

    const customer = boardFindCustomer_(ss, customerId);
    if (!customer || !boardIsEmail_(customer.email)) return;

    const sourceRow = Number(row[BOARD_COL.sourceRow - 1] || 0);
    const caseDetail = String(row[BOARD_COL.detail - 1] || '').trim();
    let summary = boardIsContactIntake_(caseDetail)
      ? BOARD_CONTACT_HEADLINE
      : BOARD_ESTIMATE_HEADLINE;
    let subject = boardInquirySubject_(caseDetail);
    let formDate = null;
    if (sourceRow >= 2 && sourceRow <= source.getLastRow()) {
      const values = source.getRange(sourceRow, 1, 1, source.getLastColumn()).getValues()[0];
      const pick = function (key) { return col[key] >= 0 ? values[col[key]] : ''; };
      const detail = String(pick('detail') || '').trim();
      summary = boardFormatInquiry_(pick, detail);
      subject = boardInquirySubject_(detail);
      formDate = boardParseDate_(pick('date')) || pick('date') || null;
    }

    mailAppendHistory_(ss, {
      date: formDate || new Date(),
      customerId: customerId,
      from: customer.email,
      subject: subject,
      summary: summary,
      aiFirst: '',
      finalText: '',
      status: MAIL_STATUS_PENDING,
      threadId: ''
    });
    listed[customerId] = true;
    added++;
  });

  if (added > 0) boardLog_('取込', '未対応の案件 ' + added + ' 件を対応リストに追加しました');
  return added;
}

/** 案件ボードのセルに収まる長さへ整える。全文はメール履歴に残る。 */
function boardTrimInquiry_(text) {
  const value = String(text == null ? '' : text).replace(/\r\n?/g, '\n').trim();
  if (!value) return '';
  return value.length > BOARD_INQUIRY_MAX ? value.slice(0, BOARD_INQUIRY_MAX) + '…（続きはメール履歴）' : value;
}

const BOARD_INQUIRY_LOOKBACK_DAYS = 60;
const BOARD_INQUIRY_MAX_CUSTOMERS = 30;

/**
 * 案件ボードの「最新のお問い合わせ内容」を最新の状態に保つ。
 *
 * 返信案の生成とは切り離してある。返信案は一度処理したスレッドを
 * 二度と読まないため、そこに相乗りすると既存のメールが反映されないため。
 * 顧客のアドレスをまとめて1回のGmail検索で引き、最後に届いた本文を書き込む。
 */
function boardRefreshInquiries_(ss) {
  // メールの検索が失敗しても、フォームの内容だけは必ず埋める
  let updated = boardFillInquiryFromForm_(ss);

  const customers = mailLoadCustomers_(ss).slice(0, BOARD_INQUIRY_MAX_CUSTOMERS);
  if (customers.length === 0) return updated;

  const byEmail = {};
  customers.forEach(function (c) { byEmail[c.email.toLowerCase()] = c.customerId; });

  const inbound = boardLatestMails_(byEmail, 'from', customers);
  const outbound = boardLatestMails_(byEmail, 'to', customers);

  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  Object.keys(byEmail).forEach(function (email) {
    const customerId = byEmail[email];
    const row = boardFindLatestCaseRow_(ss, customerId);
    if (!row) return;

    if (boardWriteMailCell_(sheet, row, BOARD_COL.lastInbound, inbound[customerId])) updated++;
    if (boardWriteMailCell_(sheet, row, BOARD_COL.lastOutbound, outbound[customerId])) updated++;
    // 過去の依頼の行に古い本文を残さない。
    // **その依頼のやりとりではなく、次の依頼が始まった時点でたまたま最後だった本文**
    // でしかなく、依頼ごとの記録と取り違えるもとになる
    updated += boardClearOldMailCells_(sheet, customerId, row);

    // 最終連絡日は、受信・送信のうち新しいほうに合わせる
    const dates = [inbound[customerId], outbound[customerId]]
      .filter(function (m) { return m; }).map(function (m) { return m.date; });
    if (dates.length === 0) return;
    const newest = new Date(Math.max.apply(null, dates));
    const current = sheet.getRange(row, BOARD_COL.lastContact).getValue();
    if (!(current instanceof Date) || newest > current) {
      sheet.getRange(row, BOARD_COL.lastContact).setValue(newest);
    }
  });

  if (updated > 0) boardLog_('取込', '最新のメール内容を ' + updated + ' 件更新しました');
  return updated;
}

/**
 * 顧客ごとの最新メールを1回の検索でまとめて取る。
 * direction が 'from' なら受信、'to' なら送信を対象にする。
 */
/**
 * 案件ボードに出す、メールの中身。
 *
 * **本文が無いメールがある。** 送り状の写真だけを送ってこられることがあり、
 * そのときは日時だけが並んで「中身が消えた」ように見えていた。
 * 本文が空なら、件名と添付の有無を代わりに出す。
 */
function boardMailSnippet_(message) {
  const body = String(mailPlainBody_(message) || '').trim();
  if (body) return body;

  const subject = String(message.getSubject() || '').trim();
  const files = message.getAttachments().map(function (a) { return a.getName(); });
  const parts = ['（本文はありません）'];
  if (subject) parts.push('件名: ' + subject);
  if (files.length > 0) parts.push('添付: ' + files.join('、'));
  return parts.join(String.fromCharCode(10));
}

function boardLatestMails_(byEmail, direction, customers) {
  const scope = direction === 'to' ? 'in:sent ' : '';
  const query = scope + 'newer_than:' + BOARD_INQUIRY_LOOKBACK_DAYS + 'd {' +
    customers.map(function (c) { return direction + ':' + c.email; }).join(' ') + '}';

  let threads;
  try {
    threads = GmailApp.search(query, 0, 50);
  } catch (err) {
    boardLog_('取込', 'メールの検索に失敗: ' + err.message);
    return {};
  }

  const latest = {};
  threads.forEach(function (thread) {
    thread.getMessages().forEach(function (message) {
      const target = direction === 'to'
        ? String(message.getTo() || '') + ' ' + String(message.getCc() || '')
        : String(message.getFrom() || '');
      const hay = target.toLowerCase();
      const hit = Object.keys(byEmail).filter(function (email) { return hay.indexOf(email) >= 0; })[0];
      if (!hit) return;
      const id = byEmail[hit];
      if (!latest[id] || message.getDate() > latest[id].date) {
        latest[id] = { date: message.getDate(), body: boardMailSnippet_(message) };
      }
    });
  });
  return latest;
}

/** 日時と本文をまとめてセルへ書く。内容が同じなら書き換えない。 */
function boardWriteMailCell_(sheet, row, col, mail) {
  if (!mail) return false;
  const when = Utilities.formatDate(mail.date, Session.getScriptTimeZone(), 'yyyy/MM/dd HH:mm');
  const text = boardTrimInquiry_(when + String.fromCharCode(10) + mail.body);
  if (!text) return false;
  if (String(sheet.getRange(row, col).getValue() || '') === text) return false;
  sheet.getRange(row, col).setValue(text);
  return true;
}

/** まだ問い合わせ内容が空の案件を、フォームの回答で埋める。 */
function boardFillInquiryFromForm_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  const source = ss.getSheetByName(BOARD_SOURCE_SHEET);
  if (!sheet || !source || sheet.getLastRow() < 2 || source.getLastRow() < 2) return 0;

  const col = boardResolveSourceColumns_(source);
  if (col.inquiry < 0) {
    const headers = source.getRange(1, 1, 1, source.getLastColumn()).getValues()[0]
      .map(function (h) { return String(h || '').trim(); }).filter(function (h) { return h; });
    boardLog_('取込', '問い合わせ内容の列が見つかりません。Responsesの見出し: ' + headers.join(' / '));
    return 0;
  }

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  let filled = 0;
  const skipped = [];

  rows.forEach(function (row, i) {
    if (!String(row[BOARD_COL.caseId - 1] || '').trim()) return;

    const sourceRow = Number(row[BOARD_COL.sourceRow - 1] || 0);
    if (sourceRow < 2 || sourceRow > source.getLastRow()) {
      // すでに中身があるなら、埋める必要がない。困っていないものを並べない
      if (!String(row[BOARD_COL.formInquiry - 1] || '').trim()) {
        skipped.push(row[BOARD_COL.caseId - 1] + '（元回答行が不明）');
      }
      return;
    }

    const text = boardTrimInquiry_(source.getRange(sourceRow, col.inquiry + 1).getValue());
    if (!text) {
      skipped.push(row[BOARD_COL.caseId - 1] + '（フォームの記入なし）');
      return;
    }
    // フォームの内容は後から変わらないため、常に上書きして正しい状態に保つ
    if (String(row[BOARD_COL.formInquiry - 1] || '') === text) return;
    sheet.getRange(i + 2, BOARD_COL.formInquiry).setValue(text);
    filled++;
  });

  boardTraceSkipped_(skipped);
  return filled;
}

/**
 * 取り込み元の見分け。**問い合わせ窓口と見積もりフォームを取り違えない。**
 *
 * どちらも同じ Responses タブに入るため、以前はすべて「見積もりフォームに
 * 回答がありました」と記録していた。問い合わせ窓口のお客様は見積もりを
 * していないのに、返信案まで「見積もりフォームより〜」で始まっていた。
 * 問い合わせ窓口（gas/contact-form）は依頼内容の先頭に必ずこの印を付ける。
 */
const BOARD_CONTACT_PREFIX = '問い合わせ窓口より：';
const BOARD_CONTACT_HEADLINE = 'サイトの問い合わせ窓口からお問い合わせがありました。（見積もりフォームではありません）';
const BOARD_ESTIMATE_HEADLINE = '見積もりフォームに回答がありました。';
const BOARD_CONTACT_SUBJECT = '問い合わせ窓口からのお問い合わせ';
const BOARD_ESTIMATE_SUBJECT = '見積もりフォームからのお問い合わせ';

function boardIsContactIntake_(detail) {
  return String(detail || '').trim().indexOf(BOARD_CONTACT_PREFIX) === 0;
}

/** 問い合わせ窓口の印を外した、ご希望のサービス名。 */
function boardStripContactPrefix_(detail) {
  const text = String(detail == null ? '' : detail);
  return boardIsContactIntake_(text) ? text.trim().slice(BOARD_CONTACT_PREFIX.length).trim() : text;
}

function boardInquirySubject_(detail) {
  return boardIsContactIntake_(detail) ? BOARD_CONTACT_SUBJECT : BOARD_ESTIMATE_SUBJECT;
}

/**
 * すでに記録した問い合わせ窓口の行を、見積もりフォーム扱いから直す。
 * 何度呼んでも同じ結果になる（直し済みの行は印が消えているので拾わない）。
 */
function boardRelabelContactInquiries_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_MAILS);
  if (!sheet || sheet.getLastRow() < 2) return 0;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues();
  let fixed = 0;
  rows.forEach(function (row, i) {
    // メールから作った行には触らない。フォームの回答から作った行だけ
    if (String(row[BOARD_MAIL_COL.messageId - 1] || '').trim()) return;
    const subject = String(row[BOARD_MAIL_COL.subject - 1] || '');
    const summary = String(row[BOARD_MAIL_COL.summary - 1] || '');
    if (subject !== 'フォームからのお問い合わせ') return;

    const contact = summary.indexOf('【選択された内容】\n' + BOARD_CONTACT_PREFIX) >= 0;
    if (contact) {
      const text = summary
        .replace(BOARD_ESTIMATE_HEADLINE, BOARD_CONTACT_HEADLINE)
        .replace('【お問い合わせ内容・ご要望】', '【お問い合わせ内容】')
        .replace('【選択された内容】\n' + BOARD_CONTACT_PREFIX, '【ご希望のサービス】\n');
      sheet.getRange(i + 2, BOARD_MAIL_COL.summary).setValue(text);
    }
    sheet.getRange(i + 2, BOARD_MAIL_COL.subject).setValue(contact ? BOARD_CONTACT_SUBJECT : BOARD_ESTIMATE_SUBJECT);
    fixed++;
  });
  if (fixed > 0) boardLog_('移行', 'フォームから作った ' + fixed + ' 件の件名を、問い合わせ窓口と見積もりフォームに分けました');
  return fixed;
}

/** フォーム回答の内容を、確認画面に出すための文章にまとめる。 */
function boardFormatInquiry_(pick, detail) {
  const inquiry = String(pick('inquiry') || '').trim();
  if (boardIsContactIntake_(detail)) {
    return [
      BOARD_CONTACT_HEADLINE,
      '',
      '【お問い合わせ内容】',
      inquiry || '（記入なし）',
      '',
      '【ご希望のサービス】',
      boardStripContactPrefix_(detail) || '（未選択）'
    ].join('\n');
  }
  const monthly = String(pick('monthly') || '').trim();
  const unitPrice = String(pick('unitPrice') || '').trim();
  return [
    BOARD_ESTIMATE_HEADLINE,
    '',
    '【お問い合わせ内容・ご要望】',
    inquiry || '（記入なし）',
    '',
    '【選択された内容】',
    detail || '（なし）',
    monthly ? '月間予定数: ' + monthly : '',
    unitPrice ? '概算単価: ' + unitPrice : ''
  ].filter(function (line, i) { return line !== '' || i < 8; }).join('\n');
}

function boardUpsertCustomer_(sheet, data) {
  const existing = boardFindCustomerRowByEmail_(sheet, data.email);
  if (existing) {
    sheet.getRange(existing, BOARD_CUSTOMER_COL.updatedAt).setValue(new Date());
    if (data.detail) sheet.getRange(existing, BOARD_CUSTOMER_COL.detail).setValue(data.detail);
    return sheet.getRange(existing, BOARD_CUSTOMER_COL.id).getValue();
  }

  const row = sheet.getLastRow() + 1;
  const customerId = boardNextCustomerId_(sheet);

  // **ぶつかったら、何もせずに止める。** 同じ番号を名乗ると、別のお客様と
  // 一つに見えてしまう。返信の宛先も依頼フォームのURLも入れ替わる。
  // 実際、松下様が既存のC004を名乗り、案件ボードで別のお客様と並んだ
  if (!customerId || boardFindCustomerRowById_(sheet, customerId)) {
    boardLog_('②エラー', '顧客IDを決められないため、' + data.email +
      ' の取り込みを見送りました。顧客タブの顧客IDをご確認ください。');
    return '';
  }
  const values = new Array(BOARD_CUSTOMER_HEADERS.length).fill('');
  values[BOARD_CUSTOMER_COL.id - 1] = customerId;
  values[BOARD_CUSTOMER_COL.company - 1] = data.company;
  values[BOARD_CUSTOMER_COL.name - 1] = data.name;
  values[BOARD_CUSTOMER_COL.email - 1] = data.email;
  values[BOARD_CUSTOMER_COL.tel - 1] = data.tel;
  values[BOARD_CUSTOMER_COL.detail - 1] = data.detail;
  values[BOARD_CUSTOMER_COL.monthly - 1] = data.monthly;
  values[BOARD_CUSTOMER_COL.yearly - 1] = data.yearly;
  values[BOARD_CUSTOMER_COL.unitPrice - 1] = data.unitPrice;
  values[BOARD_CUSTOMER_COL.firstAt - 1] = data.date;
  values[BOARD_CUSTOMER_COL.updatedAt - 1] = new Date();

  sheet.getRange(row, 1, 1, BOARD_CUSTOMER_HEADERS.length).setValues([values]);
  return customerId;
}

/**
 * お客様の返信本文から、T1でお伺いした項目を抜き出す。
 * 「・ストア名（予定でも可）：〇〇」のように、見出しと値が同じ行にある形を想定する。
 * 引用された空欄のテンプレートは値が無いため、自然に無視される。
 */
function boardExtractCustomerIntake_(text) {
  return boardMatchIntake_(boardParseLabeledLines_(text), BOARD_CUSTOMER_INTAKE);
}

/** 案件側に保管する項目を抜き出す。 */
function boardExtractCaseIntake_(text) {
  return boardMatchIntake_(boardParseLabeledLines_(text), BOARD_CASE_INTAKE);
}

/** 「見出し：値」の行を集める。括弧書きの補足と空白は落とす。 */
function boardParseLabeledLines_(text) {
  const found = {};
  String(text || '').split('\n').forEach(function (raw) {
    const line = raw.replace(/^[\s>＞・･]+/, '').trim();
    const match = line.match(/^([^：:]+)[：:]\s*(.*)$/);
    if (match) {
      const label = match[1].replace(/[（(].*?[)）]/g, '').replace(/\s/g, '').trim();
      const value = match[2].trim();
      if (label && value) found[label] = value;
      return;
    }

    // コロンを付け忘れた行。「見出し 値」の形で、見出しが完全に一致するものだけ拾う。
    // 知っている見出しに限るので、ふつうの文章を取り違えることはない
    const bare = line.replace(/[（(].*?[)）]/g, '').match(/^(\S+)[\s　]+(.+)$/);
    if (!bare) return;
    if (!BOARD_INTAKE_LABELS[bare[1]]) return;
    if (bare[2].trim()) found[bare[1]] = bare[2].trim();
  });
  return found;
}

function boardMatchIntake_(labels, definitions) {
  const found = {};
  definitions.forEach(function (item) {
    if (labels[item.label]) found[item.col] = labels[item.label];
  });
  return found;
}

/** 抜き出した内容を案件へ書き込む。値が入っている項目だけを更新する。 */
function boardApplyCaseIntake_(ss, customerId, values, onlyEmpty) {
  const keys = Object.keys(values);
  if (keys.length === 0) return 0;

  const row = boardFindLatestCaseRow_(ss, customerId);
  if (!row) return 0;

  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  let changed = 0;
  keys.forEach(function (key) {
    const col = BOARD_COL[key];
    if (!col) return;
    const cell = sheet.getRange(row, col);
    const now = String(cell.getValue() || '').trim();
    if (now === values[key]) return;
    // 後追いの補完では、空欄だけを埋める。手で直した値を上書きしない
    if (onlyEmpty && now) return;
    cell.setValue(values[key]);
    changed++;
  });

  if (changed > 0) boardLog_('案件情報', customerId + ' の初回ご依頼予定数などを更新しました');
  return changed;
}

/** 抜き出した内容を顧客タブへ書き込む。値が入っている項目だけを更新する。 */
function boardApplyCustomerIntake_(ss, email, values, onlyEmpty) {
  const keys = Object.keys(values);
  if (keys.length === 0) return 0;

  const sheet = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  const row = sheet ? boardFindCustomerRowByEmail_(sheet, email) : 0;
  if (!row) return 0;

  const changed = [];
  keys.forEach(function (key) {
    const col = BOARD_CUSTOMER_COL[key];
    if (!col) return;
    const cell = sheet.getRange(row, col);
    const now = String(cell.getValue() || '').trim();
    if (now === values[key]) return;
    // 後追いの補完では、空欄だけを埋める。手で直した値を上書きしない
    if (onlyEmpty && now) return;
    cell.setValue(values[key]);
    changed.push(BOARD_CUSTOMER_HEADERS[col - 1]);
  });

  if (changed.length > 0) {
    sheet.getRange(row, BOARD_CUSTOMER_COL.updatedAt).setValue(new Date());
    boardLog_('顧客情報', email + ' の ' + changed.join('・') + ' を更新しました');
  }
  return changed.length;
}

/**
 * 記録済みのメールを読み直し、顧客情報の空欄だけを埋める。
 *
 * 取り込みは新着を記録したときにしか走らない。
 * 読み取りの条件を直しても、すでに記録されたメールには反映されないため、
 * 初期セットアップのたびに受信本文を見直す。**空欄だけを埋め、既存の値は触らない。**
 */
function boardBackfillIntake_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_MAILS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues();
  let filled = 0;

  rows.forEach(function (row) {
    const email = String(row[BOARD_MAIL_COL.from - 1] || '').trim();
    const body = mailUnstamp_(row[BOARD_MAIL_COL.summary - 1]);
    if (!email || !body) return;
    try {
      filled += boardApplyCustomerIntake_(ss, email, boardExtractCustomerIntake_(body), true);
      boardApplyCaseIntake_(ss, row[BOARD_MAIL_COL.customerId - 1], boardExtractCaseIntake_(body), true);
    } catch (err) {
      boardLog_('②エラー', '顧客情報の補完に失敗: ' + err.message);
    }
  });

  if (filled > 0) boardLog_('顧客情報', '空欄だった ' + filled + ' 項目を過去のメールから補いました');
  return filled;
}

/**
 * 次の顧客ID。**いちばん大きい番号の次**を返す。
 *
 * 以前は行番号から作っていた。片づけたお客様をタブから移したぶん行が減り、
 * 使用中の番号を作り直してしまった。案件IDと同じ数え方にそろえる。
 * **片づけたお客様の番号も使い切ったものとして数える。**
 */
function boardNextCustomerId_(sheet) {
  const ids = [];
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, BOARD_CUSTOMER_COL.id, sheet.getLastRow() - 1, 1).getValues()
      .forEach(function (row) { ids.push(row[0]); });
  }
  boardArchivedCustomerIds_(sheet.getParent()).forEach(function (id) { ids.push(id); });

  let max = 0;
  ids.forEach(function (value) {
    const m = String(value || '').trim().match(/^C(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return 'C' + boardPad_(max + 1, 3);
}

/** 片づけたお客様の顧客ID。採番のときに一緒に数える。 */
function boardArchivedCustomerIds_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_ARCHIVE_CUSTOMERS);
  if (!sheet || sheet.getLastRow() < 2) return [];
  // 片づけ先は顧客タブの並びのまま写しているので、同じ列を読めばよい
  return sheet.getRange(2, BOARD_CUSTOMER_COL.id, sheet.getLastRow() - 1, 1).getValues()
    .map(function (row) { return String(row[0] || '').trim(); })
    .filter(function (id) { return id; });
}

/** 顧客IDで顧客タブの行を探す。見つからなければ 0。 */
function boardFindCustomerRowById_(sheet, customerId) {
  if (!sheet || sheet.getLastRow() < 2 || !customerId) return 0;
  const rows = sheet.getRange(2, BOARD_CUSTOMER_COL.id, sheet.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === String(customerId).trim()) return i + 2;
  }
  return 0;
}

function boardFindCustomerRowByEmail_(sheet, email) {
  const last = sheet.getLastRow();
  if (last < 2 || !email) return 0;
  const emails = sheet.getRange(2, BOARD_CUSTOMER_COL.email, last - 1, 1).getValues();
  for (let i = 0; i < emails.length; i++) {
    if (String(emails[i][0]).trim().toLowerCase() === String(email).trim().toLowerCase()) return i + 2;
  }
  return 0;
}

/**
 * 案件ボードの「お客様」列（C列）に、顧客タブの主要項目をメモ（ホバーで見える注釈）として表示する。
 * BOARD_CUSTOMER_INTAKE の9項目（ストア名・会社名・代表者名義・請求先/返送先の住所等）を対象とする。
 * これらは既に案件ボードの他の列に出ている情報（お客様名・依頼内容など）とは重複しない。
 * mailCheckNow / mailScanFromTrigger の1サイクルごとに全行まとめて再計算する。
 */
function boardRefreshCustomerNotes_(ss) {
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  const customers = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  if (!cases || !customers || cases.getLastRow() < 2) return;

  const byId = {};
  if (customers.getLastRow() > 1) {
    customers.getRange(2, 1, customers.getLastRow() - 1, BOARD_CUSTOMER_HEADERS.length).getValues()
      .forEach(function (row) { byId[String(row[BOARD_CUSTOMER_COL.id - 1] || '').trim()] = row; });
  }

  const caseRows = cases.getRange(2, 1, cases.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  const notes = caseRows.map(function (row) {
    const customerId = String(row[BOARD_COL.customerId - 1] || '').trim();
    const cust = customerId ? byId[customerId] : null;
    return [cust ? boardBuildCustomerNote_(cust) : ''];
  });

  cases.getRange(2, BOARD_COL.customer, notes.length, 1).setNotes(notes);
}

/** メールアドレス＋BOARD_CUSTOMER_INTAKE の9項目を「ラベル：値」の形で1行ずつ並べる。未回答は（未回答）と表示する。 */
function boardBuildCustomerNote_(custRow) {
  const email = String(custRow[BOARD_CUSTOMER_COL.email - 1] || '').trim();
  const lines = ['メールアドレス：' + (email || '（未登録）')];
  BOARD_CUSTOMER_INTAKE.forEach(function (item) {
    const col = BOARD_CUSTOMER_COL[item.col];
    const value = String(custRow[col - 1] || '').trim();
    lines.push(item.label + '：' + (value || '（未回答）'));
  });
  return lines.join('\n');
}

/**
 * 依頼内容に混ざっている「月間予定数：○点」を取り除く。
 *
 * **依頼内容は、そのご依頼で何をするかだけにする。** 月間予定数は
 * お客様の予定であってご依頼の中身ではない。案件ごとに書いてあると、
 * 同じお客様の別のご依頼と見分けがつかず、行も1行分ふくらむ。
 * 顧客タブに残るので、必要ならそちらを見る。
 */
function boardStripMonthlyFromDetail_(ss) {
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!cases || cases.getLastRow() < 2) return 0;

  const range = cases.getRange(2, BOARD_COL.detail, cases.getLastRow() - 1, 1);
  const values = range.getValues();
  let updated = 0;

  values.forEach(function (row) {
    const current = String(row[0] || '');
    if (current.indexOf('月間予定数') < 0) return;
    // **行ごと捨てない。** 古い書き方では「〇〇／月間予定数：50点」と
    // 1行に詰め込んでいた。行を落とすと依頼内容ごと消える
    const next = current.split(String.fromCharCode(10))
      .map(function (line) {
        const at = line.indexOf('月間予定数');
        if (at < 0) return line;
        return line.slice(0, at).replace(/[　\s]*／[　\s]*$/, '').trim();
      })
      .filter(function (line) { return line !== ''; })
      .join(String.fromCharCode(10))
      .trim();
    if (next === current) return;
    row[0] = next;
    updated++;
  });

  if (updated > 0) {
    range.setValues(values);
    boardFitDetailRows_(cases);
    boardLog_('修正', '依頼内容から月間予定数を外しました（' + updated + '件）');
  }
  return updated;
}

/** 全ての案件行に「次にやること」と「対応者」の数式を入れ直す。 */
function boardRefreshFormulas_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return;
  for (let row = 2; row <= sheet.getLastRow(); row++) {
    if (!String(sheet.getRange(row, BOARD_COL.caseId).getValue() || '').trim()) continue;
    boardSetTodoFormula_(sheet, row);
    boardSetOwnerFormula_(sheet, row);
    boardSetEstimateFormula_(sheet, row);
  }
  boardRefreshUnreplied_(sheet.getParent());
}

/**
 * 依頼確定へ進める情報がそろっているかを調べる。
 * 見積もり回答で伺った項目のうち、埋まっていないものを返す。
 */
function boardEvaluateReadiness_(ss, customerId) {
  const customer = boardFindCustomerRow_(ss, customerId);
  const missing = [];
  if (!customer) return { ready: false, missing: ['顧客情報'] };

  // **契約が済んだお客様に、初回の聞き取りの不足を出さない。**
  // 返送のご連絡をするときに「会社名が無い」と言われても、することがない
  if (String(customer.values[BOARD_CUSTOMER_COL.signedAt - 1] || '').trim()) {
    return { ready: true, missing: [] };
  }

  BOARD_CUSTOMER_INTAKE.forEach(function (item) {
    const col = BOARD_CUSTOMER_COL[item.col];
    if (!col || item.optional) return;
    if (!String(customer.values[col - 1] || '').trim()) missing.push(item.label);
  });

  const caseRow = boardFindLatestCaseRow_(ss, customerId);
  if (caseRow) {
    const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
    const firstQty = String(customer.values[BOARD_CUSTOMER_COL.firstQty - 1] || '').trim();
    const qty = String(sheet.getRange(caseRow, BOARD_COL.qty).getValue() || '').trim();
    // 予定点数が既に入っていれば、初回ご依頼予定数は無くても進められる
    if (!firstQty && !qty) missing.push('初回ご依頼予定数');
  }
  return { ready: missing.length === 0, missing: missing };
}

/** お客様が答えた初回の見立て。案件ボードから顧客タブへ移した。 */
/**
 * そのお客様の依頼フォームのURL。
 *
 * **鍵が無ければ何も返さない。** 鍵の無いURLを送ると、開いても弾かれる。
 * 差し込み先の行は、中身が空なら自動で消える。
 */
/**
 * 公開中のウェブアプリのURL。
 *
 * **ScriptApp.getService().getUrl() は当てにならない。**
 * 実際に公開しているデプロイとは別のIDを返すことがあり、その場合
 * 「現在、ファイルを開くことができません」とだけ出て原因が分からない。
 * スクリプトプロパティ BOARD_WEB_APP_URL に入れた実物を最優先で使う。
 */
function boardWebAppUrl_() {
  const saved = String(
    PropertiesService.getScriptProperties().getProperty(BOARD_PROP_WEB_APP_URL) || ''
  ).trim();
  if (saved) return saved.replace(/[?#].*$/, '');
  try {
    return String(ScriptApp.getService().getUrl() || '');
  } catch (err) {
    return '';
  }
}

function boardOrderFormUrl_(customer) {
  const key = customer ? String(customer.formKey || '').trim() : '';
  if (!customer || !key) return '';

  const tail = 'cid=' + encodeURIComponent(customer.id) + '&k=' + encodeURIComponent(key);
  const own = String(
    PropertiesService.getScriptProperties().getProperty(BOARD_PROP_FORM_BASE_URL) || ''
  ).trim();
  // 自社サイトに置いたページは、page=order を自分で付けるので要らない
  if (own) {
    const root = own.replace(/[?#].*$/, '');
    return (root.charAt(root.length - 1) === '/' ? root : root + '/') + '?' + tail;
  }

  const base = boardWebAppUrl_();
  return base ? base + '?page=order&' + tail : '';
}

function boardFindCustomerPlan_(ss, customerId) {
  const found = boardFindCustomerRow_(ss, customerId);
  if (!found) return { firstQty: '', firstDate: '' };
  return {
    firstQty: found.values[BOARD_CUSTOMER_COL.firstQty - 1],
    firstDate: found.values[BOARD_CUSTOMER_COL.firstDate - 1]
  };
}

function boardFindCustomerRow_(ss, customerId) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  if (!sheet || sheet.getLastRow() < 2 || !customerId) return null;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CUSTOMER_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][BOARD_CUSTOMER_COL.id - 1]).trim() === String(customerId).trim()) {
      return { row: i + 2, values: rows[i] };
    }
  }
  return null;
}

/**
 * 案件を1行足す。**依頼ごとに1行。**
 *
 * 同じ瞬間に2件届いても取りこぼさないよう、書き込みは順番待ちにする。
 * 順番待ちを入れないと、2つの実行が同じ行番号を読んで片方が上書きされ、
 * 依頼が黙って消える。
 */
function boardAppendCase_(ss, options) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet) return null;

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    boardLog_('②エラー', '案件の追加が混み合っています: ' + err.message);
    throw new Error('いま混み合っています。恐れ入りますが、もう一度お試しください。');
  }

  try {
    const customerId = String(options.customerId || '').trim();
    const values = new Array(BOARD_CASE_HEADERS.length).fill('');

    // 前の依頼から引き継ぐ値。日付・点数・追跡番号は引き継がない
    if (options.carryFrom) {
      BOARD_CASE_CARRIED.forEach(function (key) {
        values[BOARD_COL[key] - 1] = options.carryFrom[BOARD_COL[key] - 1];
      });
    }
    Object.keys(options.values || {}).forEach(function (key) {
      if (BOARD_COL[key]) values[BOARD_COL[key] - 1] = options.values[key];
    });

    values[BOARD_COL.caseId - 1] = options.caseId || boardNextCaseId_(sheet, customerId);
    values[BOARD_COL.customerId - 1] = customerId;
    values[BOARD_COL.status - 1] = options.status || BOARD_STATUS_NEW;

    const row = sheet.getLastRow() + 1;
    sheet.getRange(row, 1, 1, BOARD_CASE_HEADERS.length).setValues([values]);
    boardSetTodoFormula_(sheet, row);
    boardSetOwnerFormula_(sheet, row);
    boardSetEstimateFormula_(sheet, row);
    boardForceRowHeight_(sheet, row, 1);
    boardFitDetailRow_(sheet, row);
    return { row: row, caseId: values[BOARD_COL.caseId - 1] };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 次の案件ID。
 *
 * そのお客様に案件が既にあれば**いちばん古い案件IDに枝番**を足す（A005 → A005-2）。
 * 初めてのお客様には新しい番号を振る。
 * **行番号からは作らない。** 並べ替えると番号が変わってしまう。
 */
function boardNextCaseId_(sheet, customerId) {
  const rows = (sheet.getLastRow() > 1
    ? sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues()
    : [])
    // **片づけた案件の番号も使い切ったものとして数える。**
    // 入れないと A012 を片づけた翌日に、別のご依頼がまた A012 を名乗る
    .concat(boardArchivedCaseRows_(sheet.getParent()));

  let parent = '';
  let branch = 1;
  let maxNumber = 0;

  rows.forEach(function (row) {
    const id = String(row[BOARD_COL.caseId - 1] || '').trim();
    if (!id) return;

    const m = id.match(/^A(\d+)(?:-(\d+))?$/);
    if (m) maxNumber = Math.max(maxNumber, Number(m[1]));

    if (String(row[BOARD_COL.customerId - 1] || '').trim() !== customerId) return;
    if (!m) return;
    const base = 'A' + m[1];
    if (!parent || Number(m[1]) < Number(parent.slice(1))) parent = base;
    if (base === parent || !parent) branch = Math.max(branch, Number(m[2] || 1));
  });

  if (!parent) return 'A' + boardPad_(maxNumber + 1, 3);

  // 枝番は、その親を持つ行だけを数え直す
  let last = 1;
  rows.forEach(function (row) {
    const id = String(row[BOARD_COL.caseId - 1] || '').trim();
    const m = id.match(/^(A\d+)(?:-(\d+))?$/);
    if (!m || m[1] !== parent) return;
    last = Math.max(last, Number(m[2] || 1));
  });
  return parent + '-' + (last + 1);
}

/** 案件IDを「親」と「枝番」に分ける。並べ替えに使う。 */
function boardCaseIdParts_(caseId) {
  const m = String(caseId || '').trim().match(/^A(\d+)(?:-(\d+))?$/);
  if (!m) return { number: 0, branch: 0 };
  return { number: Number(m[1]), branch: Number(m[2] || 1) };
}

/**
 * 案内メール作成日が空の案件を、メール履歴の記録から埋める。
 *
 * 「対応を選ぶ」から送った分はこの列を書いていなかったため、
 * 依頼確定の対応をした行の返信日時を使って後から補う。
 */
function boardBackfillGuideDate_(ss) {
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  const mails = ss.getSheetByName(BOARD_SHEET_MAILS);
  if (!cases || !mails || cases.getLastRow() < 2 || mails.getLastRow() < 2) return 0;

  const sentAt = {};
  mails.getRange(2, 1, mails.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues()
    .forEach(function (row) {
      if (String(row[BOARD_MAIL_COL.responseType - 1] || '').indexOf('依頼確定') !== 0) return;
      const when = row[BOARD_MAIL_COL.sentAt - 1] || row[BOARD_MAIL_COL.date - 1];
      if (!(when instanceof Date)) return;
      const id = String(row[BOARD_MAIL_COL.customerId - 1] || '').trim();
      if (!id) return;
      if (!sentAt[id] || when > sentAt[id]) sentAt[id] = when;
    });

  const rows = cases.getRange(2, 1, cases.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  let filled = 0;
  rows.forEach(function (row, i) {
    if (row[BOARD_COL.guideDraftAt - 1]) return;
    const id = String(row[BOARD_COL.customerId - 1] || '').trim();
    if (!sentAt[id]) return;
    cases.getRange(i + 2, BOARD_COL.guideDraftAt).setValue(sentAt[id]);
    boardSetTodoFormula_(cases, i + 2);
    filled++;
  });

  if (filled > 0) boardLog_('整理', '案内メール作成日を ' + filled + ' 件補完しました');
  return filled;
}

/**
 * 「お客様の登録状況」列を、全案件ぶん書き直す。
 *
 * **ステータスには触らない。** ここで作業の進み具合まで動かしていたころは、
 * 質問に返信しただけの案件が勝手に先へ進んでいた。
 */
function boardRefreshRegistration_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  let changed = 0;
  // 同じお客様が何行もある。1人につき一度だけ調べる
  const cache = {};

  rows.forEach(function (row, i) {
    if (!String(row[BOARD_COL.caseId - 1] || '').trim()) return;
    const customerId = String(row[BOARD_COL.customerId - 1] || '').trim();
    if (cache[customerId] === undefined) {
      cache[customerId] = boardRegistrationOf_(ss, customerId);
    }
    const next = cache[customerId];
    if (next === String(row[BOARD_COL.registration - 1] || '').trim()) return;

    sheet.getRange(i + 2, BOARD_COL.registration).setValue(next);
    boardSetTodoFormula_(sheet, i + 2);
    changed++;
  });

  if (changed > 0) boardLog_('整理', 'お客様の登録状況を ' + changed + ' 件更新しました');
  return changed;
}

/**
 * そのお客様の登録がどこまで済んでいるか。
 * 署名・支払確認日が入っていれば契約済み。カード登録と契約書署名は初回だけなので、
 * 以降のご依頼は支払い・署名待ちを飛ばして進む。
 */
function boardRegistrationOf_(ss, customerId) {
  if (!customerId) return BOARD_REG_UNKNOWN;
  const customer = boardFindCustomerRow_(ss, customerId);
  if (!customer) return BOARD_REG_UNKNOWN;

  // **契約はお客様のもの。依頼ごとに違ってはいけない。**
  // 案件行にも署名日を持っていたころは、同じお客様なのに
  // 過去の依頼が「情報不足」、いまの依頼が「契約済み」と食い違っていた
  if (customer.values[BOARD_CUSTOMER_COL.signedAt - 1]) return BOARD_REG_SIGNED;
  return boardEvaluateReadiness_(ss, customerId).ready ? BOARD_REG_OK : BOARD_REG_SHORT;
}

/** 契約まで済んでいるお客様か。「依頼確定」のどちらを勧めるかに使う。 */
function boardIsRepeatCustomer_(registration) {
  return BOARD_REG_DONE.indexOf(String(registration || '').trim()) >= 0;
}

/**
 * 次に動くのが自分かお客様かを、ステータスから自動で表示する。
 * 未返信のメールがあるあいだは、案件がどこまで進んでいても動くのは自分。
 */
/**
 * 「請求見込み」を数式で置く。
 *
 * **まだ請求はしない。見えるようにするだけ。** これまでは返送のときに
 * 点数×単価で金額が決まり、割引・割増はどこにも効いていなかった。
 * 先に数字を出して、送る前に目で確かめられるようにする。
 *
 * 　（単価 ＋ お客様の単価調整 ＋ この依頼の単価調整）× 点数
 * 　＋ お客様の固定調整 ＋ この依頼の固定調整
 *
 * 単価が空なら顧客タブの単価を使う。点数は返送 → お預かり → ご申告の順。
 * 数式にしてあるので、点数や調整を直せばその場で入れ替わる。
 */
function boardSetEstimateFormula_(sheet, row) {
  const at = function (col) { return '$' + boardColLetter_(BOARD_COL[col]) + row; };
  const num = function (ref) { return 'N(' + ref + ')'; };

  // 顧客タブから、そのお客様にずっと効く単価と調整を引く
  const lookup = function (col) {
    return "IFERROR(VLOOKUP(" + at('customerId') + ",'" + BOARD_SHEET_CUSTOMERS + "'!$A:$" +
      boardColLetter_(BOARD_CUSTOMER_HEADERS.length) + ',' + col + ',FALSE),0)';
  };

  const qty = 'IFS(' + num(at('shippedQty')) + '>0,' + num(at('shippedQty')) + ',' +
    num(at('receivedQty')) + '>0,' + num(at('receivedQty')) + ',' +
    'TRUE,' + num(at('qty')) + ')';
  // 案件の単価が空のときだけ、顧客タブの単価を使う
  const base = 'IF(' + at('unitPrice') + '="",' + num(lookup(BOARD_CUSTOMER_COL.unitPrice)) +
    ',' + num(at('unitPrice')) + ')';
  const unit = base + '+' + num(lookup(BOARD_CUSTOMER_COL.priceAdjust)) + '+' + num(at('priceAdjust'));
  const flat = num(lookup(BOARD_CUSTOMER_COL.flatAdjust)) + '+' + num(at('flatAdjust'));

  sheet.getRange(row, BOARD_COL.estimate).setFormula(
    '=IF(OR(' + at('caseId') + '="",' + at('status') + '="' + BOARD_STATUS_CLOSED + '",' + qty + '=0),"",' +
    'ROUND((' + unit + ')*' + qty + '+' + flat + '))'
  );
}

function boardSetOwnerFormula_(sheet, row) {
  const status = '$' + boardColLetter_(BOARD_COL.status) + row;
  const unreplied = '$' + boardColLetter_(BOARD_COL.unreplied) + row;

  // **登録請求書を送るまでは、動くのはこちら。**
  // ステータスは「支払い・署名待ち」でも、まだお客様は待たされている側。
  // 対応者が「お客様」のままだと、初回のお客様に請求書を送り忘れる
  const sentAt = 'IFERROR(VLOOKUP($' + boardColLetter_(BOARD_COL.customerId) + row +
    ",'" + BOARD_SHEET_CUSTOMERS + "'!$A:$" + boardColLetter_(BOARD_CUSTOMER_HEADERS.length) +
    ',' + BOARD_CUSTOMER_COL.regInvoiceSent + ',FALSE),"")';

  const cases = Object.keys(BOARD_STATUS_OWNER).map(function (name) {
    return status + '="' + name + '","' + BOARD_STATUS_OWNER[name] + '"';
  }).join(',');
  sheet.getRange(row, BOARD_COL.owner).setFormula(
    '=IF($' + boardColLetter_(BOARD_COL.caseId) + row + '="","",IFS(' +
    unreplied + '<>"","自分",' +
    'AND(' + status + '="' + BOARD_STATUS_SIGNING + '",' + sentAt + '=""),"自分",' +
    cases + ',TRUE,""))'
  );
}

/**
 * 「未請求の返送」列を全案件ぶん書き直す。
 *
 * **月で区切らない。** 請求書が送られるまで出し続けるので、
 * 先月請求し忘れた返送も翌月以降ずっと残り、見落とさない。
 *
 * 終わった案件（返送済・見送り）にも出す。作業は終わっていても請求だけ残るため。
 */
function boardRefreshUnbilled_(ss) {
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!cases || cases.getLastRow() < 2) return;

  const open = {};
  const ships = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (ships && ships.getLastRow() > 1) {
    ships.getRange(2, 1, ships.getLastRow() - 1, BOARD_SHIPMENT_HEADERS.length).getValues()
      .forEach(function (row, i) {
        const caseId = String(row[BOARD_SHIPMENT_COL.caseId - 1] || '').trim();
        if (!caseId) return;
        if (BOARD_SHIPMENT_UNBILLED.indexOf(String(row[BOARD_SHIPMENT_COL.status - 1] || '').trim()) < 0) return;
        const when = row[BOARD_SHIPMENT_COL.date - 1];
        if (!open[caseId]) open[caseId] = [];
        open[caseId].push({
          row: i + 2,
          at: when instanceof Date ? when.getTime() : 0,
          label: when instanceof Date
            ? Utilities.formatDate(when, Session.getScriptTimeZone(), 'yyyy/MM/dd')
            : '?'
        });
      });
  }

  const unpaid = boardUnpaidInvoiceCases_(ss);
  boardTraceUnpaid_(unpaid);
  const base = ss.getUrl().split('#')[0] + '#gid=' + (ships ? ships.getSheetId() : 0) + '&range=A';
  const rows = cases.getLastRow() - 1;
  const caseIds = cases.getRange(2, BOARD_COL.caseId, rows, 1).getValues();
  const blank = SpreadsheetApp.newRichTextValue().setText('').build();

  const wroteUnbilled = [];
  // **日付に化けさせない。** 日付書式のセルに 2026/09/14 と書くと 9/14 と表示される
  cases.getRange(2, BOARD_COL.unbilled, rows, 1).setNumberFormat('@');
  cases.getRange(2, BOARD_COL.unbilled, rows, 1).setRichTextValues(
    caseIds.map(function (row) {
      const caseId = String(row[0] || '').trim();
      if (!caseId) return [blank];

      const all = open[caseId] || [];
      const hits = all.slice()
        .sort(function (a, b) { return b.at - a.at; })
        .slice(0, BOARD_UNREPLIED_MAX_LINKS);
      const rest = all.length - hits.length;
      const labels = hits.map(function (h) { return h.label; });

      let text = labels.join(BOARD_UNREPLIED_SEPARATOR) + (rest > 0 ? ' +' + rest : '');
      wroteUnbilled.push(caseId + '=' + text);
      if (unpaid[caseId]) text = (text ? text + '　' : '') + BOARD_UNPAID_LABEL;
      if (!text) return [blank];

      const value = SpreadsheetApp.newRichTextValue().setText(text);
      let at = 0;
      hits.forEach(function (h, n) {
        value.setLinkUrl(at, at + labels[n].length, base + h.row);
        at += labels[n].length + BOARD_UNREPLIED_SEPARATOR.length;
      });
      return [value.build()];
    })
  );
  boardTraceWrote_('未請求の返送', wroteUnbilled);
}

/**
 * 追跡番号を、運送業者の追跡ページへのリンクにする。
 *
 * 番号だけ見ても荷物の居場所は分からない。一覧から1回で開けるようにする。
 * **数として扱わせない。** 12桁の数字はそのままだと 1.23E+11 と表示され、
 * 先頭の0も消える。書く前に文字列の書式へ戻す。
 * 運送業者が分からない案件はリンクにしない。**当て推量で別の会社へ飛ばさない。**
 */
function boardRefreshTrackingLinks_(ss) {
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!cases || cases.getLastRow() < 2) return 0;

  const rows = cases.getLastRow() - 1;
  const carriers = cases.getRange(2, BOARD_COL.carrier, rows, 1).getValues();
  let linked = 0;

  // ① お客様からこちらへ届いた荷物
  linked += boardWriteTrackingColumn_(cases, BOARD_COL.tracking, rows,
    cases.getRange(2, BOARD_COL.tracking, rows, 1).getValues().map(function (row, i) {
      return {
        text: String(row[0] == null ? '' : row[0]).trim(),
        carrier: String(carriers[i][0] || '').trim()
      };
    }));

  // ② こちらからお客様へ返した荷物。**もとは返送履歴。**
  // 請求の台帳と食い違わないよう、案件ボード側は毎回そこから書き直す
  const returned = boardReturnShipments_(ss);
  linked += boardWriteTrackingColumn_(cases, BOARD_COL.returnTracking, rows,
    cases.getRange(2, BOARD_COL.caseId, rows, 1).getValues().map(function (row) {
      const hit = returned[String(row[0] || '').trim()] || {};
      return { text: String(hit.tracking || ''), carrier: String(hit.carrier || '') };
    }));

  return linked;
}

/** 追跡番号の列をまとめて書く。数として扱われないよう、文字列の書式にしてから入れる。 */
function boardWriteTrackingColumn_(sheet, col, rows, items) {
  let linked = 0;
  const range = sheet.getRange(2, col, rows, 1);
  range.setNumberFormat('@');
  range.setRichTextValues(items.map(function (item) {
    const value = SpreadsheetApp.newRichTextValue().setText(item.text);
    if (!item.text) return [value.build()];
    const url = orderTrackingUrl_(item.carrier, item.text);
    if (url) {
      value.setLinkUrl(0, item.text.length, url);
      linked++;
    }
    return [value.build()];
  }));
  return linked;
}

/**
 * 案件ごとの、返した荷物の追跡番号と運送業者。返送履歴がもと。
 *
 * 業者の列は後から足したので、古い記録では空になっている。
 * その場合は送ったお知らせの本文から読み、シートにも書き戻す。
 */
function boardReturnShipments_(ss) {
  const out = {};
  const sheet = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (!sheet || sheet.getLastRow() < 2) return out;

  sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_SHIPMENT_HEADERS.length).getValues()
    .forEach(function (row, i) {
      const caseId = String(row[BOARD_SHIPMENT_COL.caseId - 1] || '').trim();
      const tracking = String(row[BOARD_SHIPMENT_COL.tracking - 1] || '').trim();
      if (!caseId || !tracking) return;

      let carrier = String(row[BOARD_SHIPMENT_COL.carrier - 1] || '').trim();
      if (!carrier) {
        carrier = boardCarrierFromText_(String(row[BOARD_SHIPMENT_COL.body - 1] || ''));
        if (carrier) sheet.getRange(i + 2, BOARD_SHIPMENT_COL.carrier).setValue(carrier);
      }
      // 同じ案件を2回返していれば、新しいほうを出す
      out[caseId] = { tracking: tracking, carrier: carrier };
    });
  return out;
}

/** どの案件に何を書いたか。書式が混ざる原因を追うための控え。 */
function boardTraceWrote_(label, list) {
  try {
    const text = list.filter(function (v) { return v.indexOf('=') !== v.length - 1; }).join('／');
    const props = PropertiesService.getScriptProperties();
    const key = 'BOARD_TRACE_' + label;
    if (props.getProperty(key) === text) return;
    props.setProperty(key, text);
    boardLog_('表示', label + 'を書き直しました: ' + (text || '（すべて空）'));
  } catch (err) {
    // 記録に失敗しても本体は止めない
  }
}

/**
 * 未入金として拾えた案件を、変わったときだけ記録に残す。
 *
 * 請求済の返送があるのに案件ボードへ「未入金あり」が出ない、という
 * 原因の分からない食い違いがあった。**次に起きたとき、どちらが欠けているか分かるようにする。**
 * 毎回は書かない。中身が前回と変わったときだけ。
 */
function boardTraceUnpaid_(unpaid) {
  try {
    const ids = Object.keys(unpaid).sort().join(',');
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('UNPAID_TRACE') === ids) return;
    props.setProperty('UNPAID_TRACE', ids);
    boardLog_('請求', '未入金として拾えた案件: ' + (ids || '（なし）'));
  } catch (err) {
    // 記録に失敗しても本体は止めない
  }
}

/** お客様ごとに、いちばん新しい依頼が何番目の行かを返す。 */
function boardNewestCaseRows_(caseIds, customerIds, statuses) {
  const best = {};
  const found = {};
  caseIds.forEach(function (row, i) {
    const caseId = String(row[0] || '').trim();
    if (!caseId) return;
    if (BOARD_FINISHED_STATUSES.indexOf(String(statuses[i][0] || '').trim()) >= 0) return;
    const customerId = String(customerIds[i][0] || '').trim();
    if (!customerId) return;

    const parts = boardCaseIdParts_(caseId);
    const rank = parts.number * 1000 + parts.branch;
    if (best[customerId] !== undefined && best[customerId] >= rank) return;
    best[customerId] = rank;
    found[customerId] = i;
  });
  return found;
}

/**
 * 請求書は送ったが、まだ入金が確認できていない案件。
 *
 * 返送履歴の状態がそのまま請求の進み具合を表す。
 * 送信済・請求書作成済 → 未請求（日付リンク）／請求済 → 未入金あり／支払い済 → 何も出さない。
 */
function boardUnpaidInvoiceCases_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  const found = {};
  if (!sheet || sheet.getLastRow() < 2) return found;

  sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_SHIPMENT_HEADERS.length).getValues()
    .forEach(function (row) {
      if (String(row[BOARD_SHIPMENT_COL.status - 1] || '').trim() !== SHIP_STATUS_BILLED) return;
      const caseId = String(row[BOARD_SHIPMENT_COL.caseId - 1] || '').trim();
      if (caseId) found[caseId] = true;
    });
  return found;
}

/**
 * 「未返信」列を全案件ぶん書き直す。
 *
 * ここは数式にしない。件数と飛び先の行を1つの数式で求めようとすると、
 * 開いた範囲（A2:A）の長さの扱いがスプレッドシート側の判断に左右され、
 * 件数が0になったり飛び先が別の行になったりした。
 * メール履歴を読んで数えるだけなので、こちらで計算して書くほうが確実。
 *
 * メール履歴に動きがあるところから毎回呼ぶ。
 * 10分ごとの自動チェックでも通るため、ずれても次の実行で直る。
 */
function boardRefreshUnreplied_(ss) {
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!cases || cases.getLastRow() < 2) return;

  // 顧客ごとに、対応中のメールの行番号と受信日を集める
  const open = {};
  const mails = ss.getSheetByName(BOARD_SHEET_MAILS);
  if (mails && mails.getLastRow() > 1) {
    mails.getRange(2, 1, mails.getLastRow() - 1, BOARD_MAIL_HEADERS.length).getValues()
      .forEach(function (row, i) {
        const id = String(row[BOARD_MAIL_COL.customerId - 1] || '').trim();
        if (!id) return;
        if (MAIL_OPEN_STATUSES.indexOf(String(row[BOARD_MAIL_COL.status - 1] || '').trim()) < 0) return;
        const when = row[BOARD_MAIL_COL.date - 1];
        if (!open[id]) open[id] = [];
        open[id].push({
          row: i + 2,
          at: when instanceof Date ? when.getTime() : 0,
          label: when instanceof Date
            ? Utilities.formatDate(when, Session.getScriptTimeZone(), 'yyyy/MM/dd')
            : '?'
        });
      });
  }

  const base = ss.getUrl().split('#')[0] + '#gid=' + (mails ? mails.getSheetId() : 0) + '&range=A';
  const rows = cases.getLastRow() - 1;
  const caseIds = cases.getRange(2, BOARD_COL.caseId, rows, 1).getValues();
  const customerIds = cases.getRange(2, BOARD_COL.customerId, rows, 1).getValues();
  const statuses = cases.getRange(2, BOARD_COL.status, rows, 1).getValues();
  const blank = SpreadsheetApp.newRichTextValue().setText('').build();
  // メールはお客様に届く。依頼ごとの行に同じものを並べても仕方がないので、
  // **そのお客様のいちばん新しい依頼にだけ**出す
  const newest = boardNewestCaseRows_(caseIds, customerIds, statuses);

  const wroteUnreplied = [];
  // **日付に化けさせない。** 日付書式のセルに 2026/09/14 と書くと 9/14 と表示される
  cases.getRange(2, BOARD_COL.unreplied, rows, 1).setNumberFormat('@');
  cases.getRange(2, BOARD_COL.unreplied, rows, 1).setRichTextValues(
    caseIds.map(function (row, i) {
      if (!String(row[0] || '').trim()) return [blank];
      // 終わった案件には出さない。「対応を選ぶ」の一覧と同じ扱いにする
      if (BOARD_FINISHED_STATUSES.indexOf(String(statuses[i][0] || '').trim()) >= 0) return [blank];
      if (newest[String(customerIds[i][0] || '').trim()] !== i) return [blank];
      const hits = open[String(customerIds[i][0] || '').trim()];
      if (!hits || hits.length === 0) return [blank];

      // 届いた日の新しいものから並べ、1通ずつ別のリンクにする
      const shown = hits.slice()
        .sort(function (a, b) { return b.at - a.at; })
        .slice(0, BOARD_UNREPLIED_MAX_LINKS);
      const rest = hits.length - shown.length;
      const labels = shown.map(function (h) { return h.label; });
      wroteUnreplied.push(String(row[0] || '') + '=' + labels.join(','));
      const value = SpreadsheetApp.newRichTextValue()
        .setText(labels.join(BOARD_UNREPLIED_SEPARATOR) + (rest > 0 ? ' +' + rest : ''));

      let at = 0;
      shown.forEach(function (h, n) {
        value.setLinkUrl(at, at + labels[n].length, base + h.row);
        at += labels[n].length + BOARD_UNREPLIED_SEPARATOR.length;
      });
      return [value.build()];
    })
  );
  boardTraceWrote_('未返信', wroteUnreplied);
}

/**
 * 「次にやること」を数式で出す。
 *
 * 未返信のメールがあれば、案件がどこまで進んでいてもそれが最優先。
 * 問合せの段階では、お客様の登録状況を見て次の一手が変わる。
 */
function boardSetTodoFormula_(sheet, row) {
  const cell = function (col) { return '$' + boardColLetter_(col) + row; };
  const b = cell(BOARD_COL.status);
  const reg = cell(BOARD_COL.registration);
  const from = cell(BOARD_COL.dueFrom);
  const to = cell(BOARD_COL.dueTo);
  // 依頼日の列はやめた。ご発送待ちの日数は**案内メールを送った日**から数える
  const guided = cell(BOARD_COL.guideDraftAt);
  const last = cell(BOARD_COL.lastContact);
  // 荷受待ちは、お客様が発送された日から数える
  const shipped = cell(BOARD_COL.shippedAt);
  const dueEnd = 'IF(' + to + '="",' + from + ',' + to + ')';
  // 放置に気づけるよう、待たせている日数を添える
  const elapsedFrom = function (since) {
    return 'IF(' + since + '="",""," ("&TEXT(MAX(0,TODAY()-' + since + '),"0")&"日経過)")';
  };
  const ready = 'OR(' + reg + '="' + BOARD_REG_OK + '",' + reg + '="' + BOARD_REG_SIGNED + '")';
  // 登録請求書の送付日は顧客タブへ移した。顧客IDで引く
  const sentAt = 'IFERROR(VLOOKUP(' + cell(BOARD_COL.customerId) + ",'" + BOARD_SHEET_CUSTOMERS +
    "'!$A:$" + boardColLetter_(BOARD_CUSTOMER_HEADERS.length) + ',' +
    BOARD_CUSTOMER_COL.regInvoiceSent + ',FALSE),"")';
  const formula = '=IF(' + cell(BOARD_COL.caseId) + '="","",IFS(' +
    cell(BOARD_COL.unreplied) + '<>"","メールに返信する",' +
    b + '="' + BOARD_STATUS_NEW + '",IF(' + ready + ',"依頼確定メールを送る","不足情報のご返信待ち"),' +
    b + '="' + BOARD_STATUS_SIGNING + '",IF(' + sentAt + '="","請求書を送る",' +
      'IF(' + reg + '="' + BOARD_REG_SIGNED + '","お客様のご発送待ち",' +
      '"支払い情報の登録・署名待ち"&' + elapsedFrom(sentAt) + ')),' +
    b + '="' + BOARD_STATUS_WAITING_SHIP + '","お客様のご発送待ち"&' + elapsedFrom(guided) + ',' +
    b + '="' + BOARD_STATUS_SHIPPED + '",IF(' + from + '="","受取準備（納期の返信）",' +
      '"作業チームへ共有・荷受待ち")&' + elapsedFrom(shipped) + ',' +
    b + '="' + BOARD_STATUS_WORKING + '","作業"&IF(' + from + '="","","（納期 "&TEXT(' + dueEnd + ',"m/d")&"）"),' +
    b + '="' + BOARD_STATUS_REVIEW + '","納品データのご確認待ち"&' + elapsedFrom(last) + ',' +
    'TRUE,""))';
  sheet.getRange(row, BOARD_COL.todo).setFormula(formula);
}

/**
 * 画面の日時入力（2026-09-01T18:30）を Date に直す。
 * 読み取れない書き方は null を返す。**推測で送らない。**
 */
function boardFromInputDateTime_(value) {
  const m = String(value == null ? '' : value).trim()
    .match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T ](\d{1,2}):(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0);
}

function boardColLetter_(col) {
  let s = '';
  let n = col;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function boardPad_(num, size) {
  let s = String(num);
  while (s.length < size) s = '0' + s;
  return s;
}

/**
 * お客様が書いた日付を読み取る。
 * 「2026年9月1日」「2026/9/1」「9/1」などに対応し、
 * 「9月上旬」のように日が定まらない書き方は読み取らない。
 */
function boardParseDate_(value) {
  if (value instanceof Date) return value;
  const text = String(value == null ? '' : value).replace(/[０-９]/g, function (c) {
    return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
  }).trim();
  if (!text) return null;

  let m = text.match(/(\d{4})\s*[年\/\-.]\s*(\d{1,2})\s*[月\/\-.]\s*(\d{1,2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));

  m = text.match(/(\d{1,2})\s*[月\/\-.]\s*(\d{1,2})/);
  if (m) {
    const month = Number(m[1]);
    const day = Number(m[2]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const today = new Date();
    const date = new Date(today.getFullYear(), month - 1, day);
    // 過ぎた日付なら翌年のこととみなす
    if (date < new Date(today.getFullYear(), today.getMonth(), today.getDate())) {
      date.setFullYear(today.getFullYear() + 1);
    }
    return date;
  }
  return null;
}

/** 「50点」「約50」などから点数だけを取り出す。読み取れなければ空。 */
function boardExtractCount_(value) {
  if (typeof value === 'number') return value;
  const match = String(value == null ? '' : value).replace(/[０-９]/g, function (c) {
    return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
  }).match(/\d+/);
  return match ? Number(match[0]) : '';
}

function boardIsEmail_(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

// ------------------------------------------------------------
// サイドパネル
// ------------------------------------------------------------

function boardOpenPanel() {
  boardUseCurrentColumns_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getActiveSheet();
  if (sheet.getName() !== BOARD_SHEET_CASES) {
    SpreadsheetApp.getUi().alert('「案件ボード」タブで、開きたい案件の行を選んでから実行してください。');
    return;
  }
  const row = sheet.getActiveRange().getRow();
  if (row < 2 || !sheet.getRange(row, BOARD_COL.caseId).getValue()) {
    SpreadsheetApp.getUi().alert('案件の行を選んでから実行してください。');
    return;
  }
  PropertiesService.getUserProperties().setProperty('BOARD_ACTIVE_ROW', String(row));
  SpreadsheetApp.getUi().showSidebar(
    HtmlService.createTemplateFromFile('Board').evaluate().setTitle('案件の詳細')
  );
}

function boardGetActiveCase() {
  boardUseCurrentColumns_();
  const row = Number(PropertiesService.getUserProperties().getProperty('BOARD_ACTIVE_ROW') || 0);
  if (!row) throw new Error('案件が選択されていません。');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  const v = sheet.getRange(row, 1, 1, BOARD_CASE_HEADERS.length).getValues()[0];
  const customer = boardFindCustomer_(ss, v[BOARD_COL.customerId - 1]);
  return {
    row: row,
    caseId: v[BOARD_COL.caseId - 1],
    status: v[BOARD_COL.status - 1],
    customer: v[BOARD_COL.customer - 1],
    qty: v[BOARD_COL.qty - 1],

    dueFrom: boardToInputDate_(v[BOARD_COL.dueFrom - 1]),
    dueTo: boardToInputDate_(v[BOARD_COL.dueTo - 1]),
    todo: v[BOARD_COL.todo - 1],
    customerId: v[BOARD_COL.customerId - 1],
    detail: v[BOARD_COL.detail - 1],
    unitPrice: v[BOARD_COL.unitPrice - 1],
    email: customer ? customer.email : '',
    emailValid: customer ? boardIsEmail_(customer.email) : false
  };
}

function boardSaveCase(data) {
  boardUseCurrentColumns_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  const row = Number(data.row);
  sheet.getRange(row, BOARD_COL.qty).setValue(data.qty === '' ? '' : Number(data.qty));

  sheet.getRange(row, BOARD_COL.dueFrom).setValue(boardFromInputDate_(data.dueFrom));
  sheet.getRange(row, BOARD_COL.dueTo).setValue(boardFromInputDate_(data.dueTo));
  boardSetTodoFormula_(sheet, row);
  boardLog_('保存', data.caseId + ' を更新しました');
  return boardGetActiveCase();
}

/**
 * 案件の情報でテンプレートの変数を埋めた件名と本文を返す。
 * 予定点数が空欄のときは、その行ごと削除する（点数が空のまま送られないようにするため）。
 */
/**
 * 依頼内容から、料金と月間予定数を外した書き方。
 *
 * 返送の連絡で使う。**オプションごとの単価は実際の請求額と一致しない**
 * （数量で変わる）し、月間予定数も実際に返送した点数とは別のもの。
 * 並べて出すと、どれが請求額なのか読み取れなくなる。
 */
function boardDetailWithoutPrice_(text) {
  return String(text == null ? '' : text)
    .split('\n')
    .filter(function (line) { return line.indexOf('月間予定数') < 0; })
    .join('\n')
    .replace(/[（(]\s*[¥￥][^）)]*[)）]/g, '')
    .replace(/[ 　]{2,}/g, ' ')
    .trim();
}

/**
 * すでに返送済の案件に、返送した点数を入れ直す。
 *
 * 返送点数の列を足すまで、返送した数は返送履歴にしか無かった。
 * **空のままだと、新しい列が過去の案件では読めない。** 一度だけ埋める。
 */
function boardBackfillShippedCount_(ss) {
  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  const ships = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (!cases || !ships || cases.getLastRow() < 2 || ships.getLastRow() < 2) return 0;

  const byCase = {};
  ships.getRange(2, 1, ships.getLastRow() - 1, BOARD_SHIPMENT_HEADERS.length).getValues()
    .forEach(function (ship) {
      const caseId = String(ship[BOARD_SHIPMENT_COL.caseId - 1] || '').trim();
      const qty = boardExtractCount_(ship[BOARD_SHIPMENT_COL.qty - 1]);
      if (caseId && qty !== '') byCase[caseId] = qty;
    });

  const rows = cases.getLastRow() - 1;
  const ids = cases.getRange(2, BOARD_COL.caseId, rows, 1).getValues();
  const range = cases.getRange(2, BOARD_COL.shippedQty, rows, 1);
  const current = range.getValues();

  let filled = 0;
  const next = ids.map(function (row, i) {
    if (String(current[i][0] || '').trim()) return current[i];
    const found = byCase[String(row[0] || '').trim()];
    if (found === undefined) return current[i];
    filled++;
    return [Number(found)];
  });

  if (filled > 0) {
    range.setValues(next);
    boardLog_('移行', '返送済の案件 ' + filled + ' 件に、返送した点数を入れました');
  }
  return filled;
}

/**
 * その案件で、いま分かっている いちばん確かな点数。
 *
 * 点数は ご申告 → お預かり → 返送 と３回動く。**後の段階ほど確かな数**なので、
 * 入っているうちでいちばん後ろのものを返す。
 */
function boardBestCount_(v) {
  const order = [BOARD_COL.shippedQty, BOARD_COL.receivedQty, BOARD_COL.qty];
  for (let i = 0; i < order.length; i++) {
    const found = boardExtractCount_(v[order[i] - 1]);
    if (found !== '') return found;
  }
  return '';
}

function boardBuildTemplateText_(ss, caseRow, templateId, extra) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  const v = sheet.getRange(Number(caseRow), 1, 1, BOARD_CASE_HEADERS.length).getValues()[0];
  const customerId = v[BOARD_COL.customerId - 1];
  const customer = boardFindCustomer_(ss, customerId);
  if (!customer) throw new Error('顧客 ' + customerId + ' が「顧客」タブに見つかりません。');

  const tpl = boardFindTemplate_(ss, templateId);
  if (!tpl) throw new Error('テンプレ ' + templateId + ' が見つかりません。「テンプレ」タブをご確認ください。');

  const settings = boardGetSettings_(ss);
  // {{点数}} は「いま分かっている いちばん確かな数」。
  // 返送済なら返送した数、お預かり済ならお預かりした数、まだならご申告の数
  const qty = boardBestCount_(v);
  const vars = {
    '会社名': customer.company,
    '担当者名': customer.name,
    '依頼内容': v[BOARD_COL.detail - 1],
    // 返送の連絡だけは料金抜きで出す。請求額と取り違えられないようにする
    '依頼内容（料金なし）': boardDetailWithoutPrice_(v[BOARD_COL.detail - 1]),
    '予定点数': v[BOARD_COL.qty - 1],
    'お預かり点数': v[BOARD_COL.receivedQty - 1],
    '返送点数': v[BOARD_COL.shippedQty - 1],
    '単価': v[BOARD_COL.unitPrice - 1],

    '納期予定': boardFormatDateRange_(v[BOARD_COL.dueFrom - 1], v[BOARD_COL.dueTo - 1]),
    '案件ID': v[BOARD_COL.caseId - 1],
    '運送業者': v[BOARD_COL.carrier - 1],
    '追跡番号': v[BOARD_COL.tracking - 1],
    '営業所コード': settings['営業所コード'],
    '営業所名': settings['営業所名'],
    '発送先郵便番号': settings['発送先郵便番号'],
    '発送先宛名': settings['発送先宛名'],
    '発送先TEL': settings['発送先TEL'],
    '品名': settings['品名'],
    'ヤマト以外の発送先住所': settings['ヤマト以外の発送先住所'],
    'ヤマト以外の発送先宛名': settings['ヤマト以外の発送先宛名'],
    'メモ': v[BOARD_COL.memo - 1],
    '依頼フォームURL': boardOrderFormUrl_(customer)
  };

  // 返送の点数や追跡番号など、案件ボードに列が無い値は画面から渡してもらう
  Object.keys(extra || {}).forEach(function (key) { vars[key] = extra[key]; });

  // 画面で入力された返送点数は、まだ列に書かれていないことがある。そちらを優先する
  const typed = boardExtractCount_((extra || {})['返送点数']);
  vars['点数'] = typed !== '' ? typed : qty;

  let body = String(tpl.body || '');
  // **問い合わせ窓口のお客様に「見積もりフォームより」と書かない。**
  // 依頼内容の印（問い合わせ窓口より：）も、お客様に見せるものではない
  if (boardIsContactIntake_(vars['依頼内容'])) {
    body = body.replace(/(概算)?見積もりフォームより/g, 'ホームページのお問い合わせ窓口より');
    vars['依頼内容'] = boardStripContactPrefix_(vars['依頼内容']);
    vars['依頼内容（料金なし）'] = boardStripContactPrefix_(vars['依頼内容（料金なし）']);
  }
  // 中身が無い項目は、見出しごと行を消す
  Object.keys(vars).forEach(function (key) {
    if (String(vars[key] == null ? '' : vars[key]).trim()) return;
    body = boardDropLinesWith_(body, '{{' + key + '}}');
  });
  if (qty === '') {
    ['{{予定点数}}', '{{点数}}'].forEach(function (needle) {
      body = boardDropLinesWith_(body, needle);
    });
  }

  return {
    subject: boardDropUnknownVars_(boardFill_(tpl.subject, vars), templateId),
    body: boardDropUnknownVars_(boardFill_(body, vars), templateId),
    customer: customer,
    values: v
  };
}

/**
 * 返送1回ぶんを返送履歴に記録する。
 *
 * 案件行は次の依頼で使い回すため、依頼内容・単価・納期はいずれ上書きされる。
 * **請求の根拠が消えないよう、返送した時点の値をここで凍結する。**
 *
 * 同じメールで二度呼ばれても増えないよう、メッセージIDで重複を避ける。
 */
/**
 * その返送でいくら請求するのかを組み立てる。
 *
 * 　単価　＝ 案件の単価 ＋ お客様の単価調整 ＋ この依頼の単価調整
 * 　固定調整 ＝ お客様の固定調整 ＋ この依頼の固定調整
 *
 * 案件の単価が空なら顧客タブの単価を使う。理由も一緒に持ち、請求書の明細に出す。
 */
function boardShipmentPricing_(ss, v, customer) {
  const base = Number(v[BOARD_COL.unitPrice - 1] || (customer ? customer.unitPrice : 0) || 0);
  const found = boardFindCustomerRow_(ss, String(v[BOARD_COL.customerId - 1] || '').trim());
  const row = found ? found.values : [];

  const customerUnit = Number(row[BOARD_CUSTOMER_COL.priceAdjust - 1] || 0);
  const customerFlat = Number(row[BOARD_CUSTOMER_COL.flatAdjust - 1] || 0);
  const caseUnit = Number(v[BOARD_COL.priceAdjust - 1] || 0);
  const caseFlat = Number(v[BOARD_COL.flatAdjust - 1] || 0);

  const reasons = [];
  if (customerUnit || customerFlat) {
    reasons.push(String(row[BOARD_CUSTOMER_COL.adjustNote - 1] || 'お客様ごとの調整').split(String.fromCharCode(10)).join(' / '));
  }
  if (caseUnit || caseFlat) {
    reasons.push(String(v[BOARD_COL.adjustNote - 1] || 'この依頼の調整'));
  }

  const lines = [];
  const note = String(v[BOARD_COL.priceNote - 1] || '').trim();
  if (note) lines.push(note);
  if (customerUnit || caseUnit) {
    lines.push('単価調整 ' + ((customerUnit + caseUnit) > 0 ? '+' : '') + (customerUnit + caseUnit) + '円/点 → ' + (base + customerUnit + caseUnit) + '円/点');
  }
  if (customerFlat || caseFlat) {
    lines.push('固定調整 ' + ((customerFlat + caseFlat) > 0 ? '+' : '') + (customerFlat + caseFlat) + '円');
  }
  if (reasons.length > 0) lines.push('理由: ' + reasons.join(' / '));

  return {
    unitPrice: Math.max(0, base + customerUnit + caseUnit),
    flatAdjust: customerFlat + caseFlat,
    reason: reasons.join(' / '),
    note: lines.join(String.fromCharCode(10))
  };
}

function boardRecordShipment_(ss, caseRow, fields, mail) {
  const sheet = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (!sheet) return 0;

  const cases = ss.getSheetByName(BOARD_SHEET_CASES);
  const v = cases.getRange(Number(caseRow), 1, 1, BOARD_CASE_HEADERS.length).getValues()[0];
  const customerId = String(v[BOARD_COL.customerId - 1] || '').trim();
  const customer = boardFindCustomer_(ss, customerId);

  const qty = boardExtractCount_((fields || {}).shipQty);
  // **請求の根拠はここで凍結する。** 案件行は次のご依頼で書き換わるので、
  // あとから「この請求は何だったのか」を案件ボードでは追えなくなる
  const billing = boardShipmentPricing_(ss, v, customer);
  const unitPrice = billing.unitPrice;
  const messageId = String((mail || {}).messageId || '').trim();

  if (messageId && sheet.getLastRow() > 1) {
    const seen = sheet.getRange(2, BOARD_SHIPMENT_COL.messageId, sheet.getLastRow() - 1, 1).getValues();
    for (let i = 0; i < seen.length; i++) {
      if (String(seen[i][0] || '').trim() === messageId) return 0;
    }
  }

  const values = new Array(BOARD_SHIPMENT_HEADERS.length).fill('');
  values[BOARD_SHIPMENT_COL.date - 1] = (mail || {}).date || new Date();
  values[BOARD_SHIPMENT_COL.caseId - 1] = v[BOARD_COL.caseId - 1];
  values[BOARD_SHIPMENT_COL.customerId - 1] = customerId;
  values[BOARD_SHIPMENT_COL.customer - 1] = v[BOARD_COL.customer - 1];
  values[BOARD_SHIPMENT_COL.qty - 1] = qty === '' ? '' : Number(qty);
  values[BOARD_SHIPMENT_COL.unitPrice - 1] = unitPrice || '';
  values[BOARD_SHIPMENT_COL.flatAdjust - 1] = billing.flatAdjust || '';
  values[BOARD_SHIPMENT_COL.priceNote - 1] = billing.note;
  // 金額は数式にする（appendRow のあとで入れる）
  values[BOARD_SHIPMENT_COL.tracking - 1] = String((fields || {}).shipTracking || '').trim();
  values[BOARD_SHIPMENT_COL.carrier - 1] = String((fields || {}).shipCarrier || '').trim();
  // 送ったあとに呼ばれる。送信済みかどうかを確かめ直す必要はない
  values[BOARD_SHIPMENT_COL.status - 1] = SHIP_STATUS_SENT;
  values[BOARD_SHIPMENT_COL.detail - 1] = v[BOARD_COL.detail - 1];
  // **請求月の根拠を一緒に残す。** 数量割引の段は、お客様が発送した月で決まる
  values[BOARD_SHIPMENT_COL.startDate - 1] = v[BOARD_COL.shippedAt - 1];
  values[BOARD_SHIPMENT_COL.due - 1] = boardFormatDateRange_(v[BOARD_COL.dueFrom - 1], v[BOARD_COL.dueTo - 1]);
  values[BOARD_SHIPMENT_COL.subject - 1] = (mail || {}).subject || '';
  values[BOARD_SHIPMENT_COL.body - 1] = (mail || {}).body || '';
  values[BOARD_SHIPMENT_COL.threadId - 1] = (mail || {}).threadId || '';
  values[BOARD_SHIPMENT_COL.messageId - 1] = messageId;

  sheet.appendRow(values);
  boardSetShipmentAmountFormula_(sheet, sheet.getLastRow());
  boardForceRowHeight_(sheet, sheet.getLastRow(), 1);
  boardLog_('返送', v[BOARD_COL.caseId - 1] + '：返送履歴に記録しました（' +
    (qty === '' ? '点数未入力' : qty + '点') + '）');
  return 1;
}

/**
 * 金額の欄を数式にする。
 * 点数をあとから手で入れ直したとき、金額もその場で直る。
 */
function boardSetShipmentAmountFormula_(sheet, row) {
  const qty = '$' + boardColLetter_(BOARD_SHIPMENT_COL.qty) + row;
  const price = '$' + boardColLetter_(BOARD_SHIPMENT_COL.unitPrice) + row;
  const flat = '$' + boardColLetter_(BOARD_SHIPMENT_COL.flatAdjust) + row;
  sheet.getRange(row, BOARD_SHIPMENT_COL.amount)
    .setFormula('=IF(OR(' + qty + '="",' + price + '=""),"",' + qty + '*' + price + '+N(' + flat + '))');
}

/**
 * 下書きを廃止する前に記録した返送を「送信済」に直す。
 *
 * 画面から直接送るようになったため、これ以降「下書き」は生まれない。
 * 残っているのは、下書きを経由していた時代に**実際には送られた**返送だけ。
 */
function boardMigrateShipmentDrafts_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const range = sheet.getRange(2, BOARD_SHIPMENT_COL.status, sheet.getLastRow() - 1, 1);
  const values = range.getValues();
  let changed = 0;
  const next = values.map(function (row) {
    if (String(row[0] || '').trim() !== SHIP_STATUS_DRAFT) return [row[0]];
    changed++;
    return [SHIP_STATUS_SENT];
  });
  if (changed > 0) {
    range.setValues(next);
    boardLog_('移行', '下書きのまま残っていた返送 ' + changed + ' 件を送信済にしました');
  }
  return changed;
}

/**
 * 見出しだけ先に書き換わって、中身が1つずつずれた返送履歴を戻す。
 *
 * 固定調整・単価の内訳の列を足したとき、列を挿し込む前に見出しだけが
 * 上書きされ、以降の処理が別の列を読み書きした。
 * **返送追跡番号は金額の数式に潰された。** 本文に残っているので拾い直す。
 *
 * 見分け方は「状態」の欄が `inv:` で始まっていること。
 * 本来ここには 送信済・請求書作成済・支払い済 しか入らない。
 */
function boardRepairShipmentShift_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const width = Math.max(sheet.getLastColumn(), BOARD_SHIPMENT_HEADERS.length);
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues();

  const broken = rows.filter(function (row) {
    return String(row[BOARD_SHIPMENT_COL.status - 1] || '').indexOf('inv:') === 0;
  });
  if (broken.length === 0) return 0;

  let restored = 0;
  const next = rows.map(function (row) {
    if (String(row[BOARD_SHIPMENT_COL.status - 1] || '').indexOf('inv:') !== 0) return row;

    const out = row.slice();
    // 9列目から18列目までが、本来より2つ手前に寄っている
    for (let i = 20; i >= 11; i--) out[i - 1] = row[i - 3];
    out[BOARD_SHIPMENT_COL.flatAdjust - 1] = '';
    out[BOARD_SHIPMENT_COL.priceNote - 1] = '';

    const tracking = boardTrackingFromBody_(out[BOARD_SHIPMENT_COL.body - 1]);
    out[BOARD_SHIPMENT_COL.tracking - 1] = tracking;
    if (tracking) restored++;
    return out;
  });

  sheet.getRange(2, 1, next.length, width).setValues(next);
  for (let row = 2; row <= sheet.getLastRow(); row++) {
    if (!String(sheet.getRange(row, BOARD_SHIPMENT_COL.qty).getValue() || '').trim()) continue;
    boardSetShipmentAmountFormula_(sheet, row);
  }
  boardLog_('移行', '返送履歴のずれを ' + broken.length + ' 件戻しました（追跡番号は本文から ' +
    restored + ' 件復元）');
  return broken.length;
}

/**
 * 請求月を「2026/08」という文字のまま持たせる。
 *
 * そのまま書き戻すと、スプレッドシートが日付と読み取って 2026/08/01 になる。
 * 請求の判定には使っていないが、**台帳の見た目が変わるのは望ましくない。**
 * 列そのものを文字の書式にしてから入れ直す。
 */
function boardNormalizeBillingMonth_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const range = sheet.getRange(2, BOARD_SHIPMENT_COL.billingMonth, sheet.getLastRow() - 1, 1);
  const values = range.getValues();
  let changed = 0;

  const next = values.map(function (row) {
    const value = row[0];
    if (!(value instanceof Date)) return row;
    changed++;
    return [Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy/MM')];
  });

  range.setNumberFormat('@');
  if (changed > 0) {
    range.setValues(next);
    boardLog_('移行', '請求月 ' + changed + ' 件を文字に戻しました');
  }
  return changed;
}

/** 送ったメールの本文から、返送の追跡番号を拾う。 */
function boardTrackingFromBody_(body) {
  const hit = String(body || '').match(/追跡番号[^:：]*[:：]\s*([0-9][0-9 \-]{7,})/);
  return hit ? hit[1].replace(/[^0-9]/g, '') : '';
}

/**
 * 返送履歴に、請求の根拠になる列を足す。
 * **位置ではなく名前で挿し込む。** 位置で上書きすると、右側の中身がすべてずれる。
 */
function boardMigrateShipments_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (!sheet || sheet.getLastColumn() < 2) return;

  let headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
  if (headers.join('\t') === BOARD_SHIPMENT_HEADERS.join('\t')) return;

  headers = boardRenameColumn_(sheet, headers, '依頼日', 'お客様の発送完了日');
  // 業者が分からないと、追跡ページへのリンクが作れない
  headers = boardInsertColumnAfter_(sheet, headers, '返送追跡番号', '返送運送業者');
  headers = boardInsertColumnAfter_(sheet, headers, '単価', '固定調整');
  headers = boardInsertColumnAfter_(sheet, headers, '金額（税抜）', '単価の内訳');

  // 既にある行の金額は、固定調整を足す形に入れ直す
  for (let row = 2; row <= sheet.getLastRow(); row++) {
    if (!String(sheet.getRange(row, BOARD_SHIPMENT_COL.qty).getValue() || '').trim()) continue;
    boardSetShipmentAmountFormula_(sheet, row);
  }
  boardLog_('移行', '返送履歴に 固定調整・単価の内訳 の列を足しました');
}

function boardMigrateShipmentAmounts_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_SHIPMENTS);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const formulas = sheet.getRange(2, BOARD_SHIPMENT_COL.amount, sheet.getLastRow() - 1, 1).getFormulas();
  let changed = 0;
  formulas.forEach(function (formula, i) {
    if (String(formula[0] || '').trim()) return;
    boardSetShipmentAmountFormula_(sheet, i + 2);
    changed++;
  });
  if (changed > 0) boardLog_('移行', '返送履歴の金額 ' + changed + ' 件を自動計算にしました');
  return changed;
}

/**
 * 顧客IDに紐づく、いちばん新しい依頼の行番号。見送りだけ除く。
 *
 * **行の並びで決めない。** お客様ごとに並べ替えるので、行の位置は前後する。
 * 枝番のいちばん大きいものが最新。
 */
function boardFindLatestCaseRow_(ss, customerId) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
  if (!sheet || sheet.getLastRow() < 2 || !customerId) return 0;

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CASE_HEADERS.length).getValues();
  let found = 0;
  let best = -1;

  rows.forEach(function (row, i) {
    if (String(row[BOARD_COL.customerId - 1]).trim() !== String(customerId).trim()) return;
    if (String(row[BOARD_COL.status - 1] || '').trim() === BOARD_STATUS_CLOSED) return;

    const parts = boardCaseIdParts_(row[BOARD_COL.caseId - 1]);
    const rank = parts.number * 1000 + parts.branch;
    if (rank < best) return;
    best = rank;
    found = i + 2;
  });
  return found;
}

// ------------------------------------------------------------
// ヘルパー
// ------------------------------------------------------------

function boardFindCustomer_(ss, customerId) {
  const sheet = ss.getSheetByName(BOARD_SHEET_CUSTOMERS);
  if (!sheet || sheet.getLastRow() < 2 || !customerId) return null;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, BOARD_CUSTOMER_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][BOARD_CUSTOMER_COL.id - 1]).trim() === String(customerId).trim()) {
      const text = function (col) { return String(rows[i][BOARD_CUSTOMER_COL[col] - 1] || '').trim(); };
      return {
        row: i + 2,
        company: rows[i][BOARD_CUSTOMER_COL.company - 1],
        name: rows[i][BOARD_CUSTOMER_COL.name - 1],
        email: text('email'),
        tel: rows[i][BOARD_CUSTOMER_COL.tel - 1],
        // 請求書の宛先に使う。ここが欠けていると Square 側が空のまま作られる
        storeName: text('storeName'),
        representative: text('representative'),
        billZip: text('billZip'),
        billAddress: text('billAddress'),
        returnZip: text('returnZip'),
        returnAddress: text('returnAddress'),
        returnName: text('returnName'),
        returnTel: text('returnTel'),
        id: String(rows[i][BOARD_CUSTOMER_COL.id - 1] || '').trim(),
        unitPrice: rows[i][BOARD_CUSTOMER_COL.unitPrice - 1],
        squareId: text('squareId'),
        formKey: text('formKey'),
        // 契約書の署名日は一度見つけたら残す。メールは90日で探せなくなる
        signedAt: rows[i][BOARD_CUSTOMER_COL.signedAt - 1],
        card: text('card')
      };
    }
  }
  return null;
}

function boardFindTemplate_(ss, id) {
  const sheet = ss.getSheetByName(BOARD_SHEET_TEMPLATES);
  if (!sheet || sheet.getLastColumn() < 2) return null;
  const ids = sheet.getRange(BOARD_TEMPLATE_ROW.id, 1, 1, sheet.getLastColumn()).getValues()[0];
  for (let c = 1; c < ids.length; c++) {
    if (String(ids[c] || '').trim() !== id) continue;
    const column = sheet.getRange(1, c + 1, BOARD_TEMPLATE_ROWS.length, 1).getValues();
    return {
      subject: String(column[BOARD_TEMPLATE_ROW.subject - 1][0] || ''),
      body: String(column[BOARD_TEMPLATE_ROW.body - 1][0] || '')
    };
  }
  return null;
}

function boardGetSettings_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_SETTINGS);
  const out = {};
  if (!sheet || sheet.getLastRow() < 2) return out;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues().forEach(function (row) {
    if (row[0]) out[String(row[0]).trim()] = row[1];
  });
  return out;
}

/**
 * 差し込めなかった {{…}} が残っている行を落とす。
 *
 * **お客様に {{受付開始日}} のような文字列を見せない。**
 * 使わなくなった項目をテンプレートが参照したままだと、そのまま届いてしまう。
 * T4は自動送信なので、気づく機会がない。
 */
function boardDropUnknownVars_(text, templateId) {
  const out = String(text || '');
  if (out.indexOf('{{') < 0) return out;

  const left = [];
  const kept = out.split(String.fromCharCode(10)).filter(function (line) {
    const found = line.match(/{{[^}]*}}/g);
    if (!found) return true;
    found.forEach(function (name) { if (left.indexOf(name) < 0) left.push(name); });
    return false;
  }).join(String.fromCharCode(10));

  boardLog_('テンプレ', (templateId || '') + ' に差し込めない項目があるため、その行を外しました（' +
    left.join('、') + '）');
  return kept;
}

function boardFill_(text, vars) {
  let out = String(text || '');
  Object.keys(vars).forEach(function (key) {
    const value = vars[key] === null || vars[key] === undefined ? '' : String(vars[key]);
    out = out.split('{{' + key + '}}').join(value);
  });
  return out;
}

function boardDropLinesWith_(text, needle) {
  return String(text || '').split('\n').filter(function (line) {
    return line.indexOf(needle) < 0;
  }).join('\n');
}

function boardFormatDateRange_(from, to) {
  if (!from) return '';
  if (!to) return boardFormatDate_(from);
  return boardFormatDate_(from) + ' 〜 ' + boardFormatDate_(to);
}

function boardFormatDate_(value) {
  if (!value) return '';
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  return Utilities.formatDate(new Date(value), tz, 'yyyy年M月d日');
}

function boardToInputDate_(value) {
  if (!value) return '';
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  return Utilities.formatDate(new Date(value), tz, 'yyyy-MM-dd');
}

function boardFromInputDate_(value) {
  if (!value) return '';
  const parts = String(value).split('-');
  if (parts.length !== 3) return '';
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

function boardLog_(kind, message) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(BOARD_SHEET_LOGS);
  if (!sheet) return;
  sheet.appendRow([new Date(), kind, message]);
}

/**
 * 案件ボードの列は手で並べ替えてよい。
 * 実行のたび一度だけ見出しを読み、BOARD_COL を実際の並びに合わせる。
 */
let BOARD_COLUMNS_SYNCED = false;
/**
 * 顧客タブの列番号を、実際の見出しの並びに合わせる。
 *
 * 案件ボードと同じ考え方。**見出しがすべて揃っていれば並び順は自由。**
 * 揃っていなければ何もしない（既定の番号のまま）。
 */
function boardSyncCustomerColumns_(sheet) {
  if (!sheet || sheet.getLastColumn() < 1) return false;
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });

  const found = {};
  BOARD_CUSTOMER_HEADERS.forEach(function (name) {
    const index = headers.indexOf(name);
    if (index >= 0) found[BOARD_CUSTOMER_KEY_BY_HEADER[name]] = index + 1;
  });

  if (Object.keys(found).length !== BOARD_CUSTOMER_HEADERS.length) return false;
  Object.keys(found).forEach(function (key) { BOARD_CUSTOMER_COL[key] = found[key]; });
  return true;
}

function boardUseCurrentColumns_() {
  if (BOARD_COLUMNS_SYNCED) return;
  BOARD_COLUMNS_SYNCED = true;
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(BOARD_SHEET_CASES);
    // 見出しが揃っていなければ、その場で列を足してから引き直す。
    // 古い並びのまま既定の列番号で書き込むと、別の列を壊す
    if (sheet && !boardSyncColumns_(sheet)) boardEnsureLayout_(ss);
    // 顧客タブも実際の並びで引き直す。**依頼フォームの鍵をここから読むため、
    // 列がずれると「鍵が合いません」とだけ出て、原因が分からなくなる**
    boardSyncCustomerColumns_(ss.getSheetByName(BOARD_SHEET_CUSTOMERS));
    boardEnsureMailColumns_(ss);
  } catch (err) {
    boardLog_('移行', '列の並びを読めませんでした: ' + err.message);
  }
}

/**
 * メール履歴タブに足りない列を補う。
 * 初期セットアップを待たずにトリガーが動いても落ちないようにする。
 */
function boardEnsureMailColumns_(ss) {
  const sheet = ss.getSheetByName(BOARD_SHEET_MAILS);
  if (!sheet) return;
  const need = BOARD_MAIL_HEADERS.length;
  const short = need - sheet.getMaxColumns();
  if (short > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), short);

  let headers = sheet.getRange(1, 1, 1, need).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
  if (headers.join('\t') === BOARD_MAIL_HEADERS.join('\t')) return;

  // 名前だけ変わった列を先に付け替える。ここを飛ばすと、
  // 「無い列」とみなして挿入してしまい、右側の中身がずれる
  Object.keys(BOARD_MAIL_RENAMES).forEach(function (from) {
    headers = boardRenameColumn_(sheet, headers, from, BOARD_MAIL_RENAMES[from]);
  });

  // 下書きは廃止した。画面から直接送るので、下書きIDを控える必要がない
  const draftId = headers.indexOf('下書きID');
  if (draftId >= 0) {
    sheet.deleteColumn(draftId + 1);
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map(function (h) { return String(h || '').trim(); });
    boardLog_('移行', 'メール履歴の 下書きID 列を削除しました（下書きの廃止）');
  }

  // 対応不要は状態列に一本化した
  const dismiss = headers.indexOf('対応不要');
  if (dismiss >= 0) {
    sheet.deleteColumn(dismiss + 1);
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map(function (h) { return String(h || '').trim(); });
    boardLog_('移行', 'メール履歴の 対応不要 列を削除しました（状態列に一本化）');
  }

  // 途中に足す列は、名前で位置を決めて挿入する。そうしないと右側の中身がずれる
  BOARD_MAIL_HEADERS.forEach(function (name, i) {
    if (i === 0 || headers.indexOf(name) >= 0) return;
    if (headers.indexOf(BOARD_MAIL_HEADERS[i - 1]) < 0) return;
    headers = boardInsertColumnAfter_(sheet, headers, BOARD_MAIL_HEADERS[i - 1], name);
  });

  sheet.getRange(1, 1, 1, need).setValues([BOARD_MAIL_HEADERS]);
  boardLog_('移行', 'メール履歴の見出しを更新しました');
}

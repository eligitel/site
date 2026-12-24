// 固定ページの文章。元サイト（www.eligitel.com）の文をそのまま移したもの。文を直すときはここだけを直す。
export const site = {
  name: '株式会社Eligitel',
  title: '株式会社Eligitel | 電気通信事業に特化したコンサルティング',
  url: 'https://eligitel.com', // 正式アドレスは www なし（こうじさん 2026-12-24）。www は Cloudflare で転送する
  linkedin: 'https://www.linkedin.com/company/eligitel/',
  copyright: 'Copyright(C) 2026 Eligitel Inc. All Rights Reserved.',
};

export const home = {
  h1: 'Your trusted telco business partner',
  h2: '国内外の通信事業者の事業を、市場参入から運用まで支援しています',
  lead: '株式会社Eligitelは、事業計画の作成からサービス開発、運用まで様々な場面で、通信事業者の事業を支えるコンサルティング会社です。技術・需要・規制を見据えた最適な提案で、事業者さまの競争力と経営の予見性を高めます。',
};

export const about = {
  facts: [
    ['社名', ['株式会社Eligitel（エリジテル）']],
    ['法人番号', ['2380001033637']],
    ['設立', ['2023年4月']],
    ['資本金', ['9百万円']],
    ['所在地', ['〒105-7510 東京都港区海岸1-7-1 東京ポートシティ竹芝 10F']],
    ['代表取締役', ['安力川幸司']],
    ['認証等', ['ISO/IEC 27001:2022']],
    ['加入団体等', ['一般社団法人日本ユニファイド通信事業者協会（JUSA）', '一般社団法人日本インターネットプロバイダー協会（JAIPA）', 'IWAKI FC サポートパートナー']],
  ],
  logos: [
    ['about-iso', 'ISO 27001:2022 認証取得（Intertek、UKAS）'],
    ['about-jaipa', 'JAIPA', 'png'],
    ['about-jusa', 'JUSA 一般社団法人日本ユニファイド通信事業者協会', 'png'],
    ['about-iwakifc', 'IWAKI FC Support partner', 'png'],
  ],
  team: [
    { img: 'p-yasurikawa', role: '代表取締役 | CEO | Founder', name: '安力川幸司', body: ['20年以上の通信業界での幅広い経験。大手通信事業者の渉外部門にて通信事業法を始めとした規制・政策渉外、事業者間協議、紛争対応などに従事したあと、米国ハイテク企業と通信サービスプロダクトの日本市場参入の事業アライアンスを実現。Twilio Inc.においてアジア太平洋地域の責任者を務め、各地でのネットワークサービスを推進。2023年4月にEligitelを創業。', '[社外活動]\n・一般社団法人日本インターネットプロバイダー協会（JAIPA） モバイル部会副部会長\n・一般社団法人日本ユニファイド通信事業者協会（JUSA） 副会長・専務理事\n・電話事業者認証機構（ETOC） 運営委員、審査委員', '技術士（情報工学部門・電気電子部門）'] },
    { img: 'p-komugi', role: 'Chief People Officer (CPO)', name: 'こむぎ', body: ['こむぎ先輩は2023年に入社した重要な創業メンバーです。彼女はEligitelチームとクライアントに対する癒しと心地よい環境整備に関する責任者です。こむぎ先輩の最近の推しは骨ガムです。'] },
    { img: 'p-kobayashi', role: '取締役 COO', name: '小林茜', body: ['長年、通信事業者においてボイス事業やSMSメッセージングハブサービス、データサービス分野に携わり、事業開発や国内および海外のサプライヤーとのアライアンスの構築を行う。2024年にEligitelに入社。国内事業およびバックエンドの統括を行う。'] },
    { img: 'p-himanshu', role: 'SVP, Global Business Development', name: 'Himanshu Kumar', body: ['CCNAおよびITIL認定を取得し、テレコム業界での豊富な経験を持ち、キャリアボイスおよびデータセールス、企業向けSMS、戦略的パートナーシップにおいて14年以上の実績を誇っています。国際ボイスおよびSMSサービスのリーダーシップは、その関係管理能力の巧みさを示しています。TwilioにおいてはAPAC地域を牽引し、GMSでは副グローバルヘッドを務め、またTata Communicationsのトレーディングデスクの責任者としても活躍しました。Himanshuはビジネス管理のPGDと電気工学のBEの学位を有し、業界の最前線で卓越性を確立しています。インド・ムンバイ在住'] },
    { img: 'p-sven', role: 'Senior Advisor', name: 'Sven Grube', body: ['Eligitelにシニアアドバイザーとして参画し、国際展開およびビジネス開発を支援しています。現在はNoumena Digital AGのCROを務めており、過去10年間、Twilio Inc.で国際ビジネス開発の責任者を務め、それ以前にはUpptalkでSVPとしてビジネス開発を担当し、AmazonやTelefónicaでの経験もあります。SvenはフランスのEDHECビジネススクールでMBAを取得し、現在はドイツ・ミュンヘンに在住しています。'] },
  ],
};

export const business = {
  intro: [
    '電気通信分野においては、通信技術の高度化、IT技術との融合、さらに異業種からの参入により、競争環境が急速に変化しています。他方、各国においては、公正な競争を確保するための規制および制度が整備されており、通信事業者は国内外を問わず、これらの法令を厳格に遵守しながら事業を展開することが求められています。',
    'こうした環境下において、事業者が持続的な競争優位を確立し、経営の予見性と安定性を高めるためには、技術動向、市場ニーズ、規制環境を的確に把握し、これらを最適に組み合わせたサービスの提供が不可欠です。',
    'Eligitelは、電気通信分野に特化したコンサルティング企業です。技術・ビジネス・規制・制度といった複合的な要素を横断的に捉え、通信事業の構築と発展を支援することを強みとしています。お客様は、日本の大手通信事業者から海外の巨大企業・通信事業者まで多岐にわたります。市場参入戦略の策定から、サービス開発や事業立ち上げ支援を専門の立場から行い、外からの助言にとどまらず、お客様とワンチームになって事業に入り込み、事業計画の立案から実行支援、運営体制の構築までを一貫してサポートします。',
    '通信事業に関するご相談につきましては、どうぞお気軽にお問い合わせください。',
  ],
  strengthsTitle: '当社の強み',
  strengths: [
    ['1. 規制・制度、技術、ビジネスを横断できる専門性', '通信事業は、事業戦略だけでなく、法令・規制への適合と技術的な検討を同時に進める必要があります。Eligitelは、事業・技術・規制の異なる分野を一括して検討できるため、許認可や事業者網の相互接続といった専門領域を含め、通信事業の成功に向けた最適解を導くことができます。'],
    ['2. 立案から実行・運営まで、ワンチームで一貫支援', '事業計画の立案にとどまらず、サービス開始に向けた事業立ち上げ、本人確認（KYC）をはじめとする運営体制の構築まで、お客様とワンチームになって実行を支援します。'],
    ['3. 通信市場の健全化と発展への貢献', '個別の事業支援にとどまらず、通信市場の健全化と発展に向けた活動にも取り組んでいます。官公庁や業界関係者と連携し、制度やルールの整備、安心して利用できる通信環境づくりに貢献しています。'],
  ],
  services: [
    { id: 'research', img: 'b-research', title: '電気通信に関する制度・規制・市場等の調査・研究', body: ['国内外の電気通信市場や制度に関して、調査を行います。'] },
    { id: 'license', img: 'b-license', title: '通信事業に関する免許・認定等の取得支援・規制への対応', body: ['電気通信事業を行うためには事業性の戦略だけでなく、それらにあわせた必要な免許・認定等の取得を事業計画と合わせて支援します。当社は事業用ネットワークの構成やサービス仕様に合わせて法令遵守を確保するためのお手伝いをしています。', '・電気通信事業者届出\n・電気通信番号使用計画の認定', '*提携する弁護士等と連携しながらすすめます'] },
    { id: 'development', img: 'b-develop', title: '通信事業に関する事業開発・運営支援', body: ['通信事業は事業やサービスの戦略だけでなく、事業用設備や端末設備などの検討が必要です。さらに、これらが法令・規制を遵守する必要があります。弊社は事業・技術・規制の異なる分野を一括して検討することができます。サービス開発や事業立ち上げ、事業者間の相互接続、本人確認（KYC）をはじめとする運営体制の構築まで支援し、通信事業の成功に向けた最適解を探します。'] },
    { id: 'engineering', img: 'b-engineering', title: '技術支援（通信・電気電子分野）', body: ['通信や電気電子分野の技術サポートを行ないます。'] },
  ],
};

export const jobs = {
  en: 'Empowerment & Opportunity',
  h1: 'Jobs - 採用情報',
  sub: 'We welcome enthusiasts at Eligitel. Come and help us grow!',
  h2: '我々がいない社会より、良い社会を実現したい',
  body: [
    'Eligitelは、電気通信分野に特化したコンサルティング企業です。',
    'スマートフォン、光インターネット、電話など、私たちが日常的に利用する通信サービスは、高度な技術だけでなく、政策・規制・制度に支えられて進化してきました。',
    'Eligitelの強みは、技術・ビジネス・規制・制度といった複合的な要素を横断的に捉え、通信事業の構築と発展を支援することです。',
    '「私たちが存在することで、社会が少しでも良くなるように」という想いを胸に、日々の業務に取り組んでいます。',
    '挑戦を恐れず、成果に真摯に向き合い、知識と経験を磨き続ける意欲のある方を歓迎します。ともに学び、ともに成長し、未来を切り拓く仲間をお待ちしています。',
  ],
  workTitle: 'Eligitelの働き方・働く環境',
  workLink: 'Eligitel のワークスタイル',
  listTitle: '求人一覧',
  listEn: 'Job Opening',
  listNote: '＊非表示となった求人は充足し終了しました。',
  order: ['iwaki/business-operations-manager', 'iwaki/consultant-part-time', '総合職｜事業企画-jp', 'policyresearcher', 'business-analyst'],
};

// 「働く環境」の写真の説明（日本語、英語）。ws- の10枚は、会社のブログとお知らせに載せた写真を切り出したもの
export const workAlt = {
  'ws-shanai': ['会議室で話を聞く社員', 'Employees listening in a meeting room'],
  'w-shagai': ['会場でスライドを見ながら講演を聞く人たち', 'People listening to a talk at an external event'],
  'ws-shikaku': ['記念の盾と祝儀袋', 'A commemorative crystal award and a gift envelope'],
  'w-shoseki': ['棚に並んだ通信や法律の本', 'Books on telecommunications and law on a shelf'],
  'w-kaigai': ['海外の会議室での会合', 'A meeting in a conference room overseas'],
  'ws-eigo': ['画面に映る海外の社員とのウェブ会議', 'A web meeting with an overseas colleague on the screen'],
  'ws-style': ['ソファと机が並ぶオフィスの共用スペース', 'Shared office space with sofas and desks'],
  'ws-flex': ['夕方の川沿いを散歩するこむぎ先輩', 'Komugi on an evening walk by the river'],
  'ws-remote': ['ノートパソコンに向かうこむぎ先輩', 'Komugi at a laptop'],
  'ws-jitan': ['森の中で社員と子どもたちが過ごす様子', 'Employees and children spending time together in the woods'],
  'w-diversity': ['屋外で話す社員', 'Employees talking outdoors'],
  'w-ikuji': ['子どもと料理をする社員', 'An employee cooking with a child'],
  'w-family': ['会社の電話を体験する子ども', 'A child trying out an office telephone'],
  'ws-hoken': ['毛布の上で眠るこむぎ先輩', 'Komugi asleep on a blanket'],
  'w-kyujitsu': ['海に浮かぶカヤックと緑の山', 'A kayak on the sea in front of green hills'],
  'w-kinenbi': ['いちごのケーキ', 'A strawberry cake'],
  'ws-dc': ['オフィスの窓から見える東京の街', 'View over Tokyo from the office window'],
  'w-iwakifc': ['スタジアムでいわきFCを応援する様子', 'Supporting Iwaki FC at the stadium'],
  'w-shokuji': ['焼肉を囲む食事会', 'A meal together around a grill'],
  'ws-keicho': ['包まれた一輪のカーネーション', 'A single wrapped carnation'],
};

export const workstyle = {
  h1: 'Eligitel の 働き方・働く環境',
  lead: ['Eligitelは小さな会社であることを活かし、効率的に楽しく仕事ができる環境づくりをすすめています。', 'このページではEligitelの働く環境をご紹介します。'],
  chapters: [
    ['1．プロフェッショナルとなるために', [
      ['ws-shanai', '社内研修制度', 'スキルアップのために社内の勉強会に参加できます。'],
      ['w-shagai', '社外研修制度', '業務に必要な幅広い知見を得るため、社外のカンファレンスやイベントに参加することが可能です。'],
      ['ws-shikaku', '資格取得支援', 'スキルの向上、社員の自発的な学習の支援を目的として受験費用や合格時の祝い金を支給します。'],
      ['w-shoseki', '書籍購入・貸与', 'スキルアップのために書籍を購入・貸与します。'],
      ['w-kaigai', '海外研修派遣', '多様な文化や働き方、考え方を学ぶために海外研修へ派遣しています。'],
      ['ws-eigo', '英語学習支援制度', '英語力向上を目指す社員のために、会社が学習コースを用意しています。'],
    ]],
    ['2．自分らしく、効率的に働くために', [
      ['ws-style', 'ワークスタイルの選択', '株式会社Eligitelではスペシャリスト職と企画研究職に分け、ワークスタイルを選択できるようにしています。'],
      ['ws-flex', 'フレックスタイム制', 'フレックスタイム制が導入されています。銀行や役所の手続きなど日常の生活が勤務の妨げにならないようフレキシブルな勤務を実現します。（企画研究職）'],
      ['ws-remote', 'リモートワーク', '社員の対面による議論、同一空間の共有による気づきやコミュニケーションを大切にしつつも、リモートワークを取り入れています。（企画研究職）'],
      ['ws-jitan', '時短勤務・パートタイム勤務', '子育て・介護と仕事が両立できるように勤務時間の制限を行った勤務が可能です。'],
    ]],
    ['3．互いを尊重しながら働くために', [
      ['w-diversity', 'ダイバシティ', 'Eligitelでは女性の方や海外に住む人、外国人が勤務しています。人種・性別・言語・文化が多様であることはチームを強くするキーであると考えています。'],
      ['w-ikuji', '育児との両立', '子育て中の社員も多く、子の看護等休暇など、育児・子育てが不利になることはありません。'],
      ['w-family', 'Eligitel ファミリーDAY', '社員の家族が参加する職場体験型イベント『EligitelファミリーDAY』を開催しています。社員を支えるご家族のみなさまが会社や仕事に理解を深めていただくためのイベントです。'],
    ]],
    ['4．福利厚生', [
      ['ws-hoken', '社会保険完備', '健康保険、厚生年金、雇用保険、労災保険を完備しています。'],
      ['w-kyujitsu', '休日', '土日祝日や年末年始休暇（12/30〜1/3）があります。有給休暇の連続取得を推奨しており、1ヶ月の連続取得も可能です。'],
      ['w-kinenbi', '記念日休暇', 'Eligitel社員は有給休暇とは別に、記念日休暇が付与されます。最も大切な記念日は社員それぞれに違うもの。記念日は各自が自由に設定します。'],
      ['ws-dc', '企業年金（DC）', '社員の皆さんが今だけでなく、将来も安心して自分らしく暮らせるよう、企業年金制度を導入しています。会社が将来のための原資を手厚く積み立て、日々の安心と豊かなセカンドライフをサポートします。'],
      ['w-iwakifc', 'いわきFC応援補助', 'いわきFCの観戦チケット費用を会社が負担します。'],
      ['w-shokuji', '食事補助（社員懇親会）', '社員同士の食事費用を会社が負担します。'],
      ['ws-keicho', '慶弔見舞', 'ご家族に慶事や不幸があった際は、見舞金の支払いや、休暇を取得できます。'],
    ]],
  ],
  back: '採用ページへ戻る',
};

export const blog = {
  h1: 'Eligitel Life',
  lead: ['仕事のことや日々のちょっとした出来事など、', 'Eligitelメンバーが社長の許可なく気ままに投稿しています。（時々社長も投稿します）'],
};

// 移行後に古いURLを新しいURLへ送る表（URLが変わらないページは書かない）
export const redirects = [
  ...['総合職｜通信政策コンサルタント-jp', '総合職｜サービス企画（マネージャー候補）jp', 'accounting', 'customersupportm', 'customersupport', 'business-operations', 'cook', 'cssv', 'csopr', 'pt-secretary', 'business-development'].map((s) => [`/jobs/${s}`, '/jobs', '募集を終えた求人（今も検索から開ける）']),
  ['/privacystat', '/stat', '今のCookie案内のリンク先。今のサイトでは404'],
  ['/en/jobs/:slug', '/jobs/:slug', '英語版の求人ページ。中身は同じ'],
  ['/blog-feed.xml', '/feed.xml', 'ブログのRSS'],
];

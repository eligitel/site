// 英語版の固定ページの文章。元サイトの英語版（www.eligitel.com/en）の文をそのまま移したもの。
// 元で日本語のまま残っている項目名は lang: 'ja' として日本語で載せている。
export const site = { name: 'Eligitel Inc.', title: 'Eligitel Inc. | Your trusted telco business partner', address: ['105-7510', '1-7-1 Kaigan, Minato-ku, Tokyo', 'Tokyo Port City Takeshiba 10F'] };
export const home = { h1: 'Your trusted telco business partner', h2: 'We support the global telecommunications operators.' };
export const about = {
  facts: [
    ['Company name', ['Eligitel Inc.']],
    ['Corporate Registration Number', ['2380001033637']],
    ['Establishment', ['April 2023']],
    ['Capital', ['9 million yen']],
    ['HQ', ['105-7510', '1-7-1 Kaigan, Minato-ku, Tokyo', 'Tokyo Port City Takeshiba 10F']],
    ['CEO | Founder', ['Koji Yasukagawa']],
    ['Certification', ['ISO/IEC 27001:2022']],
    ['Member organizations', ['Japan Unified Communications Service Provider Association (JUSA)', 'Japan Internet Providers Association (JAIPA)', 'IWAKI FC Support Partner']],
  ],
  teamTitle: 'Meet the Team',
  // 氏名は、元の英語版では Komugi 以外が空欄。会社概要の表記、日本語版の表記、姓名の読みから補った
  team: [
    { img: 'p-yasurikawa', role: 'CEO | Founder', name: 'Koji Yasukagawa', body: ['With over 20 years of extensive experience in the telecommunications industry, he has been involved in regulatory and policy affairs, inter-operator negotiations, and dispute resolution under Japan’s Telecommunications Business Act at a major telecom carrier. Later, he led business alliances to launch communication service products from U.S. high-tech companies into the Japanese market. At Twilio Inc., he served as Head of Asia Pacific, driving the expansion of network services across multiple countries. Founded Eligitel Inc. in April 2023.', 'External Activities\nJapan Internet Providers Association (JAIPA): Vice Chair, Mobile Division\nJapan Unified Communications Service Provider Association (JUSA): Executive Managing Director / Vice President\nElite Telecom Operator Certification Body (ETOC): Operations Committee Member, Examination Committee Member', 'Registered Professional Engineer (Information Engineering / Electrical and Electronic Engineering)'] },
    { img: 'p-komugi', role: 'Chief People Officer (CPO)', name: 'Komugi', body: ['Komugi, an executive, joined Eligitel in 2023 as a founding member.\nShe is in charge of creating a soothing and comfortable environment for both the Eligitel team and our valued clients.\nHer current favorite treat is bone-gum. 🦴'] },
    { img: 'p-kobayashi', role: 'Director and COO', name: 'Akane Kobayashi', body: ['With many years of experience in the telecommunications industry, she has been involved in voice services, SMS messaging hub services, and data service operations. She has led business development initiatives and built alliances with both domestic and international suppliers.', 'She joined Eligitel in 2024 and is responsible for overseeing domestic operations and backend management.'] },
    // 元の英語版はこの後の文が「His leadership of international voice and SMS services dem」で途切れているため、その文は載せていない
    { img: 'p-himanshu', role: 'SVP, Global Business Development', name: 'Himanshu Kumar', body: ['CCNA- and ITIL-certified, Himanshu has extensive experience in the telecom industry, with over 14 years of experience in carrier voice and data sales, enterprise SMS, and strategic partnerships.'] },
    { img: 'p-sven', role: 'Senior Advisor', name: 'Sven Grube', body: ['He joined Eligitel as a Senior Advisor, supporting international expansion and business development. He is currently CRO at Noumena Digital AG and for the past 10 years has been Head of International Business Development at Twilio Inc., before which he was SVP of Business Development at Upptalk, and has also worked at Amazon and Telefónica. Sven holds an MBA from EDHEC Business School in France and currently lives in Munich, Germany.'] },
  ],
};
export const business = {
  h1: 'Our values',
  intro: [
    'In the telecommunications sector, the competitive environment is rapidly changing due to advancements in communication technology, integration with IT technology, and entry of companies from other industries. On the other hand, regulations and systems to ensure fair competition are in place in various countries, and telecommunications operators, both domestically and internationally, are required to conduct their business while strictly complying with these laws and regulations.',
    'In this environment, for businesses to establish a sustainable competitive advantage and enhance the predictability and stability of their operations, it is essential to accurately grasp technological trends, market needs, and the regulatory environment, and to provide services that optimally combine these elements.',
    'Eligitel provides consulting services to domestic and international telecommunications operators regarding market entry strategy development, business development, and promotion. We offer comprehensive support, from formulating optimal business plans to implementation assistance, taking into account diverse perspectives including business, technology, and regulations.',
    'Please feel free to contact us with any inquiries regarding telecommunications services.',
  ],
  services: [
    { id: 'research', img: 'b-research', title: 'Research and studies on telecommunications systems, regulations, markets, etc.', body: ['We conduct research on domestic and international telecommunications markets and systems.'] },
    { id: 'license', img: 'b-license', title: 'Support for licensing and approval in the telecom business.', body: ['To conduct telecommunications business, we not only develop business strategies but also support the acquisition of necessary licenses and certifications in conjunction with the business plan. We assist in ensuring legal compliance in line with the configuration of the business network and service specifications.', '- Telecommunications business License\n- Approval of telecommunications number usage plan (TNUP)', '*We will proceed in cooperation with affiliated lawyers and other professionals.'] },
    { id: 'development', img: 'b-develop', title: 'Business development and management support for telecommunications businesses', body: ['We support the development and operation of communication services.'] },
    { id: 'engineering', img: 'b-engineering', title: 'Technical support (communications, electrical and electronics fields)', body: ['We provide technical support in the fields of communications, electrical and electronics.'] },
  ],
};
export const jobs = {
  h1: 'Empowerment & Opportunity', sub: 'Jobs - Recruitment information', h2: 'make better world',
  workTitle: 'Eligitel\'s working style and environment', workLink: 'How Eligitel works',
  listTitle: 'Job listings', listEn: 'Job Opening', listNote: '*The job postings that are no longer displayed have been filled and are no longer available.',
};
export const workstyle = {
  h1: 'Eligitelists\' working style and environment',
  lead: ['Eligitel leverages its small size to create an environment where employees can work efficiently and enjoyably.', 'This page introduces the work environment at Eligitel.'],
  // 元の英語版では、英語学習支援の説明が海外研修の文、企業年金と食事補助の欄が慶弔見舞の文になっている。
  // 間違った説明は載せず、英語学習支援は項目名だけ、企業年金と食事補助は載せていない
  chapters: [
    ['1. To become a professional', [
      ['ws-shanai', 'In-house training', 'You can attend in-house training sessions to improve your skills.'],
      ['w-shagai', 'External training', 'You will be able to participate in external conferences and events to gain a wide range of knowledge necessary for your work.'],
      ['ws-shikaku', 'Support for professional certifications', 'The company will cover the cost of taking the exam in order to improve skills directly related to work and to support employees\' voluntary learning.'],
      ['w-shoseki', 'Book purchase and loan', 'We provide assistance with purchasing books and loan books to help employees acquire the knowledge necessary for their work.'],
      ['w-kaigai', 'Overseas training', 'This is a program that sends employees on overseas training to acquire the knowledge and connections necessary for their work.'],
      ['ws-eigo', 'English language learning support system', ''],
    ]],
    ['2. To work efficiently in a way that suits you', [
      ['ws-style', 'Choosing a Work Style', 'At Eligitel Inc., we divide our work into specialist and planning/research roles, allowing employees to choose their preferred work style.'],
      ['ws-flex', 'Flexible working hours', 'A flexible work schedule has been implemented. This allows for flexible working hours so that daily life activities such as banking and government procedures do not interfere with work. (Planning and Research Position)'],
      ['ws-remote', 'Remote work', 'While we value face-to-face discussions between employees and the awareness and communication that comes from sharing the same space, we are also promoting efficiency by incorporating some teleworking. (Planning and Research Position)'],
      ['ws-jitan', 'Reduced working hours/part-time work', 'We have implemented time-limited working arrangements that allow employees to balance work with childcare or nursing care.'],
    ]],
    ['3. To work with mutual respect', [
      ['w-diversity', 'Diversity', 'Eligitel Inc. has a large female workforce. We also have foreigners living overseas working in managerial positions. We believe that diversity in race, gender, language, and culture is key to building a strong team.'],
      ['w-ikuji', 'Balancing work with childcare', 'Many employees are raising children, and childcare leave is available to ensure that childcare and parenting are not at a disadvantage.'],
      ['w-family', 'Eligitel Family Day', 'We hold "Eligitel Family Day," a workplace experience event for employees\' families. This event is designed to help the families who support our employees deepen their understanding of the company and their work.'],
    ]],
    ['4. Employee benefits', [
      ['ws-hoken', 'Complete social insurance', 'We provide health insurance, employee pension insurance, employment insurance, and workers\' compensation insurance.'],
      ['w-kyujitsu', 'Holiday', 'We are closed on weekends, public holidays, and the New Year holidays (December 30th to January 3rd).'],
      ['w-kinenbi', 'Anniversary leave', 'Eligitel employees are granted anniversary leave in addition to paid holidays. The most important anniversary is different for each employee. You can freely set and take anniversaries.'],
      ['w-iwakifc', 'Iwaki FC Support Subsidy', 'The company will cover the cost of tickets to support Iwaki FC, a team supported by Eligitel.'],
      ['ws-keicho', 'Congratulatory and condolence visits', 'When a family member experiences a happy or unfortunate event, you can receive a condolence payment or take time off work.'],
    ]],
  ],
  back: 'Click here for the recruitment page',
};
export const blog = { h1: 'Eligitel Life in reality', lead: ['About work and small daily events', 'Eligitel employees post at their own discretion.'] };

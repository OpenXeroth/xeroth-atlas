# Atlas regulatory position: why Xeroth pays researchers in certificates, not fungible tokens

2 December 2026 · Graham Wallington

Xeroth cannot pay Atlas researchers in a fungible token, one whose units are all interchangeable, such as the Xeroth token. In the UK, inviting people to earn one is a financial promotion that only an authorised firm may make or approve, and from 25 October 2027 paying one out from the UK is dealing as principal, which needs FCA authorisation whoever is paid. In the US, a token paid for work whose value depends on Xeroth's efforts is a security. Every route found that keeps a fungible token either leaves UK and US researchers unpaid, pays them in cash or credits, or needs FCA authorisation. A separate company outside the UK does not get round this, whoever owns it: the UK promotion rule and US securities law follow the researcher, not the payer, so such a company could pay only researchers outside the UK and the US. A research certificate, one unique non-fungible token for each accepted result, is outside the UK rules and is a digital collectible in the US. Xeroth must therefore be ready to issue research certificates to researchers who complete tasks. This document sets out the evidence. It supports section 9 of [the specification](specification.md).

## Whose risk it is

Xeroth holds no one's tokens, runs no exchange and never sells tokens for money or other cryptoassets. What remains is the act of paying people in a token Xeroth issues. A risk is Xeroth's only if a law puts the duty on the issuer or payer of the token and a regulator can reach Xeroth. Everything else sits with the researcher.

| Risk | Who bears it | Why |
| --- | --- | --- |
| Income tax on tokens received | Researcher | The tokens are their income, taxed where they live |
| Whether receiving or holding crypto is legal where they live | Researcher, and Xeroth only where the law also targets foreign providers (mainland China) | Local bans apply to residents |
| Selling the tokens | Researcher | Xeroth sells nothing and runs no exchange |
| Offering a token to the public (prospectus, white paper, securities registration) | Xeroth | These duties fall on the offeror or issuer |
| Promoting the token | Xeroth | These duties fall on whoever communicates the promotion |
| Licences for crypto businesses (exchange, custody, dealing) | Xeroth | Removed by design: no custody, no exchange, no sales |
| Paying a sanctioned person | Xeroth | In the UK, civil penalties are strict liability: OFSI, the Treasury's sanctions office, does not have to show Xeroth knew ([OFSI](https://ofsi.blog.gov.uk/2022/06/08/new-enforcement-powers-a-message-from-giles-thomson-director-of-ofsi/)) |
| Data protection | Xeroth | Wallet addresses linked to people are personal data; names never go on the chain |
| Xeroth's own tax and accounts | Xeroth | PAYE and National Insurance if staff or directors are paid in tokens; accounting for issued tokens is for the accountant |

## Risk to Xeroth by country from paying in fungible tokens

For each country the question is whether paying its residents tokens for work brings Xeroth inside a rule, and whether that country can act against a UK company with no presence there. Read on 2 December 2026.

| Country | What reaches Xeroth | Risk to Xeroth |
| --- | --- | --- |
| United Kingdom | Inviting someone to earn tokens for work is inviting them to buy a qualifying cryptoasset: the Financial Promotion Order says buying includes acquiring for valuable consideration ([Schedule 1, paragraph 28](https://www.legislation.gov.uk/uksi/2005/1529/schedule/1/paragraph/28)), and work is valuable consideration. Doing that in the course of business is a criminal offence unless an authorised firm makes or approves the communication ([FCA PS23/6](https://www.fca.org.uk/publication/policy/ps23-6.pdf)). Communications directed only at people outside the UK are exempt ([Article 12](https://www.legislation.gov.uk/uksi/2005/1529/article/12)). From 25 October 2027 public offers of qualifying cryptoassets are banned unless an exception applies. No exchange registration is needed, because Xeroth sells no tokens | **High** for invitations shown to UK residents. **None** from this rule for people outside the UK |
| European Union | MiCA's rules on offering crypto-assets to the public apply. Tokens are not "free" if the offeror receives non-monetary benefits in exchange, and work is one ([ESMA, Article 4](https://www.esma.europa.eu/publications-and-data/interactive-single-rulebook/mica/article-4-offers-public-crypto-assets-other)). The white paper is not needed for offers to fewer than 150 people per member state, or with no more than €1,000,000 of consideration in the EU over 12 months | **Medium.** National regulators have little reach over a UK company with no EU presence |
| United States | The SEC's March 2026 interpretation says airdrops are not investment contracts only where recipients give nothing; a token given for a service or task falls outside it ([Federal Register](https://www.govinfo.gov/content/pkg/FR-2026-03-23/html/2026-05635.htm)). If holders expect the token to gain value from Xeroth's work on Atlas, paying US persons is an unregistered offer of securities | **High** without an exemption |
| Canada | Securities law applies to distributions to Canadian residents from anywhere, and regulators have found most tokens sold as "utility tokens" to be securities ([CSA Staff Notice 46-308](https://www.osc.ca/en/securities-law/instruments-rules-policies/4/46-308/csa-staff-notice-46-308-securities-law)) | **Medium to high** |
| Switzerland | Utility tokens usable when issued are not treated as securities; anti-money-laundering duties for issuing payment tokens apply to Swiss issuers ([FINMA](https://www.finma.ch/en/news/2018/02/20180216-mm-ico-wegleitung/)) | **Low** |
| Japan | Registration is needed for buying, selling or exchanging crypto-assets as a business ([Payment Services Act](https://www.japaneselawtranslation.go.jp/en/laws/view/3965/en)). Paying Xeroth's own tokens for services is none of those on the face of the Act | **Low to medium,** pending the move of crypto-assets under Japan's securities law |
| South Korea | Issuing virtual assets in Korea is not permitted, and businesses that sell, exchange or broker them must register ([Chambers, Fintech 2026](https://gpg-pdf.chambers.com/fintech-2026/769/)). No published rule covers a foreign company paying Korean residents for work | **Medium,** unsettled; little reach over a UK company |
| Singapore | The new licensing regime covers firms based in Singapore and excludes utility tokens ([MAS](https://www.mas.gov.sg/news/media-releases/2025/mas-clarifies-regulatory-regime-for-digital-token-service-providers)) | **Low** |
| Mainland China | Notice No. 42 of 6 February 2026 makes all virtual-currency business illegal, including token issuance, and bars overseas entities from serving mainland residents ([Reed Smith](https://www.reedsmith.com/articles/china-s-new-regulatory-framework-on-rwa-tokenisation-stablecoins-and-other-virtual-currency-activities/)) | **Clear breach, little reach.** The researcher's own risk is high |
| India | No ban. Recipients pay 30% tax when they dispose of tokens. The 1% withholding applies to payments made for a crypto-asset, not to tokens paid for services ([Income Tax Department](https://incometaxindia.gov.in/w/taxation-of-virtual-digital-asset-vda-)) | **Low** |
| United Arab Emirates | Dubai's marketing rules reach foreign firms that market virtual assets to UAE residents, but not a firm that is not in Dubai, does no virtual-asset business there and does not target the UAE ([VARA](https://rulebooks.vara.ae/entiresection/419)) | **Low,** if Atlas does not target the UAE |
| Russia, Iran, North Korea, Syria, Cuba and the occupied areas of Ukraine | UK law prohibits dealing with designated persons anywhere, on a strict-liability basis. It does not bar everyone in these countries. Xeroth additionally refuses claims from them as its own policy | **High** for any listed person; the refusal lowers the risk |

## Why Xeroth cannot pay in fungible tokens

The matrix leaves three exposures. The UK and US ones are why Xeroth cannot pay in a fungible token; sanctions apply to any payment, certificates included. Research for this document found that the UK one has a second part, which starts on 25 October 2027 and was not in the design doc's summary.

### 1. United Kingdom: promotion now, and dealing from October 2027

**Promotion (in force now).** Under section 21 of the Financial Services and Markets Act, communicating an invitation to engage in investment activity in the course of business is a criminal offence unless an authorised firm makes or approves it ([FCA](https://www.fca.org.uk/firms/cryptoasset-financial-promotions-and-fiat-crypto-ramp-services)). Buying a qualifying cryptoasset is such an activity, and buying includes acquiring for valuable consideration, so an Atlas task offering tokens for work is a promotion. The Xeroth token is a qualifying cryptoasset because it is fungible and transferable ([paragraph 26F](https://www.legislation.gov.uk/uksi/2005/1529/schedule/1/paragraph/26F)). The offence turns on where the communication is received; communications to people outside the UK are exempt under Article 12, subject to the conditions set out under route A below.

**Public offers (from 25 October 2027).** A qualifying cryptoasset may not be offered to the UK public unless an exception applies ([Lewis Silkin](https://www.lewissilkin.com/insights/2026/02/11/financial-services-and-markets-act-2000-cryptoassets-regulations-2026-published-102mi33)), and breaching that becomes a criminal offence ([Explanatory Memorandum](https://www.legislation.gov.uk/ukdsi/2025/9780348277586/pdfs/ukdsiem_9780348277586_en_001.pdf)). The exceptions include total UK consideration of no more than £1,000,000, offers to fewer than 150 people in the UK, and offers to existing or former employees and directors; there is no exception for free or reward tokens, and consultants are not mentioned ([Schedule 1](https://www.legislation.gov.uk/uksi/2026/102/schedule/1)).

**Dealing as principal (from 25 October 2027).** On that date dealing in qualifying cryptoassets as principal becomes an activity needing FCA authorisation ([FCA PS26/18](https://www.fca.org.uk/publication/policy/ps26-18.pdf)). The FCA's guidance says the exclusion for transfers with no consideration does not apply where some form of consideration is given, and the reward exclusion covers only tokens created automatically for maintaining or validating a blockchain ([PERG 18](https://handbook.fca.org.uk/handbook/perg18)). An issuer escapes only if it does not hold itself out as willing to deal, as in the business of dealing, or as regularly soliciting the public to deal. Atlas regularly invites the public to earn tokens, so that exclusion is unlikely to hold. Unlike the promotion offence, this one is not limited to UK recipients: a UK company paying from the UK is carrying on the activity in the UK, whoever it pays. The full text of the remaining exclusions (article 9V) could not be retrieved, so one may yet apply.

### 2. United States: unregistered offer of securities

The SEC's March 2026 interpretation treats tokens given for a service or a task as given for consideration ([Federal Register](https://www.govinfo.gov/content/pkg/FR-2026-03-23/html/2026-05635.htm)). Whether the token is then a security turns on whether holders expect its value to rise from Xeroth's managerial efforts. While Xeroth runs Atlas, holds the treasury and sets fees, that expectation is likely. Paying US persons would then be an unregistered offer and sale of securities. Liability under section 5 of the Securities Act does not depend on intent, and buyers can demand rescission.

### 3. Sanctions

Paying a designated person breaches UK financial sanctions wherever they are, and OFSI's civil penalties do not require knowledge ([OFSI](https://ofsi.blog.gov.uk/2022/06/08/new-enforcement-powers-a-message-from-giles-thomson-director-of-ofsi/)). Screening a wallet address catches only addresses already listed; a listed person using a fresh wallet passes. UK law does not bar everyone in a sanctioned country. Xeroth additionally refuses claims declared from, or connecting from, Russia, Iran, North Korea, Syria, Cuba and the occupied areas of Ukraine, as its own policy.

## UK: routes that keep fungible tokens, and why each fails

Eight routes were found. Each fixes some parts of the UK exposure and not others, and none lets Xeroth pay UK researchers in transferable tokens without cash, a second company or FCA authorisation.

| Route | Promotion offence | Public-offer ban (Oct 2027) | Dealing as principal (Oct 2027) | What it costs or gives up |
| --- | --- | --- | --- | --- |
| A. No paid mode for UK residents | Fixed | Fixed | Not fixed | UK researchers work free only |
| B. Promotions approved by an authorised firm | Fixed | Not fixed | Not fixed | An approver's fees; a bridge to October 2027 at most |
| C. Stay inside a public-offer exception | Not fixed | Fixed | Not fixed | A cap of 149 UK recipients, or £1,000,000 of UK consideration a year |
| D. Pay UK researchers in pounds | Fixed | Fixed | Fixed for the UK | Cash, not tokens |
| E. Pay UK researchers in non-transferable Atlas credits | Fixed | Fixed | Fixed for the UK | Credits worth only what Xeroth sells for them |
| F. Make UK contributors employees | Not fixed | Fixed | Fixed for them | Employment costs and duties |
| G. Issue and pay from a company outside the UK | Not fixed for UK recipients | Not fixed for UK recipients | Fixed | A second company, run from outside the UK |
| H. FCA authorisation for Xeroth | Fixed | Fixed if the rules are met | Fixed | The heaviest cost of all |

### A. No paid mode for UK residents

Article 12 exempts communications directed only at people outside the UK. Because Xeroth sends from inside the UK, all four of these conditions must hold ([Article 12](https://www.legislation.gov.uk/uksi/2005/1529/article/12)):

1. The communication says it is directed only at persons outside the UK.
2. It says it must not be acted upon by persons in the UK.
3. It is not referred to in, or reachable from, anything Xeroth directs at people in the UK.
4. Xeroth has proper systems and procedures to stop UK recipients acting on it.

In Atlas this means: paid tasks and their fees are shown only after a person declares residence outside the UK; both statements appear on every paid task; visitors from UK network addresses see free mode only; payouts are refused to anyone who declared UK residence; and nothing Xeroth publishes for a UK audience links to paid tasks. The UK public-offer ban is also recipient-based, so the same exclusion takes Atlas outside it. Dealing as principal is not fixed, because Xeroth would still be paying from the UK.

### B. Promotions approved by an authorised firm

Unauthorised firms, including overseas ones, may use an FCA-authorised firm to approve their cryptoasset promotions and then communicate them lawfully to UK consumers ([Regulation Tomorrow](https://www.regulationtomorrow.com/2026/03/fca-publishes-webpage-on-cryptoasset-firms-use-of-s-21-approvers/)). The FCA says firms promoting services they lack permission for may breach section 21, and approvers should not approve promotions for anyone carrying on regulated activity without permission ([FCA](https://www.fca.org.uk/firms/new-regime-cryptoasset-regulation/s21-approvers)). If paying tokens becomes dealing as principal on 25 October 2027, approval stops being available from then. Atlas's task list changes constantly, so approval would have to cover a standing template rather than each task. No published fee scale for approvers was found.

### C. Stay inside a public-offer exception

From October 2027 an offer is lawful if UK consideration stays at or under £1,000,000, counted with connected offers over 12 months, or if it goes to fewer than 150 people in the UK ([Schedule 1](https://www.legislation.gov.uk/uksi/2026/102/schedule/1)). Atlas can count both. This deals with the public-offer ban only; the promotion offence still applies to every UK recipient.

### D. Pay UK researchers in pounds

A cash fee for work is not a cryptoasset, so neither the promotion offence, the public-offer ban nor the dealing activity arises for those payments. UK researchers are paid as contractors through Xeroth's ordinary accounts. The cost is real money where the rest of the world is paid in tokens.

### E. Pay UK researchers in non-transferable Atlas credits

A cryptoasset is not a qualifying cryptoasset if it cannot be transferred or sold for money or other cryptoassets except by redemption with the issuer, and can only be used to acquire goods or services from the issuer ([paragraph 26F](https://www.legislation.gov.uk/uksi/2005/1529/schedule/1/paragraph/26F)). Credits redeemable only for Xeroth's own services, such as compute for Atlas runs, would meet that. They are worth only what Xeroth offers for them, and converting them into transferable tokens later would be a new acquisition and a promotion again.

### F. Make UK contributors employees

The public-offer ban does not apply to offers to existing or former employees and directors made by their employer ([Schedule 1](https://www.legislation.gov.uk/uksi/2026/102/schedule/1)), and the FCA's guidance excludes tokens sold to an issuer's employees from the dealing and arranging activities ([PERG 18](https://handbook.fca.org.uk/handbook/perg18)). No employee exemption from the promotion offence for cryptoassets was found. Employment also brings PAYE, National Insurance and employment rights, which suits a few core contributors, not a crowd.

### G. Issue and pay from a company outside the UK

A company outside the UK that holds the treasury and pays non-UK researchers is not dealing in the UK, so the October 2027 dealing activity does not reach it. It must be run from outside the UK; one directed day to day from Xeroth's UK office risks being treated as acting in the UK. The FCA applies the promotion rules to overseas firms marketing to UK consumers, so this route does nothing for UK recipients and is paired with route A ([FCA](https://www.fca.org.uk/publication/correspondence/final-warning-cryptoasset-firms-marketing-consumers.pdf)). The country chosen brings its own rules: Switzerland, for instance, places anti-money-laundering duties on Swiss issuers of payment tokens ([FINMA](https://www.finma.ch/en/news/2018/02/20180216-mm-ico-wegleitung/)).

### H. FCA authorisation for Xeroth

An FCA-authorised cryptoasset firm can communicate its own promotions without an approver ([FCA](https://www.fca.org.uk/cy/node/163741)). The application window for the new regime runs from 30 September 2026 to 28 February 2027 ([Herbert Smith Freehills Kramer](https://www.hsfkramer.com/es/notes/fsrandcorpcrime/2026-posts/new-uk-cryptoasset-regime-practical-actions-for-firms-forward-planning)). This is the only route that keeps UK researchers paid in transferable tokens issued from the UK, and it carries capital, compliance and staffing costs out of proportion to Atlas today.

### What the combinations leave

No combination lets Xeroth itself pay UK researchers in a fungible token. Routes A and G together keep fungible tokens only for researchers outside the UK, paid by a second company run from outside the UK. Route A alone still leaves Xeroth dealing as principal from October 2027 whenever it pays anyone from the UK, unless one of the unread article 9V exclusions applies. Routes D and E pay UK researchers in cash or credits, not tokens. Route B ends in October 2027 at the latest. Route H is the full cost of becoming an authorised cryptoasset firm.

## US: routes that keep fungible tokens, and why each fails

US securities law follows the US recipient, so a non-UK issuing company does not help here. Five routes were found.

| Route | Status | What it costs or gives up |
| --- | --- | --- |
| A. No paid mode for US persons (Regulation S) | Available now | US researchers work free only |
| B. Rule 701 contracts for named US contributors | Available now | A written contract each, transfer restrictions on their tokens, state filings |
| C. Proposed startup exemption | Proposed, not final | Up to $5 million over four years, with filings |
| D. Make the token's value independent of Xeroth's efforts | Depends on how Atlas is run | Xeroth gives up control of the treasury and pricing |
| E. Pay US researchers in dollars | Available now | Cash, not tokens |

### A. No paid mode for US persons

Regulation S exempts offers and sales made in an offshore transaction with no directed selling efforts in the United States ([eCFR 230.903](https://www.ecfr.gov/current/title-17/chapter-II/part-230/section-230.903)). Directed selling efforts means anything that could condition the US market for the token ([Brogan Law](https://broganlaw.substack.com/p/grybniak-and-the-sword-of-damocles)); a website visible in the US can count if it targets US users. In Atlas this means: paid mode only after a person declares they are not a US person; visitors from US network addresses see free mode only; no Atlas promotion aimed at the US. Depending on the category the offering falls into, sales back to US persons may be restricted for a period after issue, up to one year for equity of non-reporting issuers ([Thomson Reuters](https://legal.thomsonreuters.com/blog/regulation-s/)).

### B. Rule 701 contracts for named US contributors

Rule 701 exempts securities issued to compensate employees, consultants and advisors of companies that are not SEC reporting companies ([SEC](https://www.sec.gov/smallbusiness/exemptofferings/rule701)). Consultants must be natural persons ([eCFR 230.701](https://www.ecfr.gov/current/title-17/chapter-II/part-230/subject-group-ECFRb33419ac951ceae/section-230.701)), and awards are made under a written compensatory plan or contract ([Wilson Sonsini](https://www.wsgr.com/en/insights/practitioner-insight-after-the-token-sale-how-to-navigate-the-federal-securities-law-issues.html)). The rule limits how much can be issued in any 12 months, larger awards trigger extra disclosure, and state securities rules must also be met ([Dilendorf](https://dilendorf.com/?p=2715)). Tokens issued this way are restricted securities and cannot be freely traded ([SEC](https://www.sec.gov/smallbusiness/exemptofferings/rule701)), so a US contributor's tokens would need a lock on transfer. This suits a small number of regular US contributors, not an open crowd.

### C. The proposed startup exemption

The SEC's Regulation Crypto Assets, proposed on 18 August 2026, includes a startup exemption permitting up to $5 million of covered investment contracts over four years, with general solicitation and retail participation allowed, subject to an SEC notice filing and periodically updated disclosure ([Covington](https://www.cov.com/news-and-insights/insights/2026/09/regulation-crypto-assets-sec-proposes-capital-raising-onramp-and-regulatory-offramp-for-digital-assets)). It also proposes a safe harbor under which the investment contract ceases to exist once the promised managerial efforts are completed ([Holland & Knight](https://www.hklaw.com/en/insights/publications/2026/08/crypto-assets-and-the-securities-laws)). Until it is adopted it gives no protection.

### D. Make the token's value independent of Xeroth

The March 2026 interpretation describes a digital commodity as one whose value comes from the programmatic operation of a functional crypto system and from supply and demand, not from the expectation of profits from the essential managerial efforts of others ([Federal Register](https://www.govinfo.gov/content/pkg/FR-2026-03-23/html/2026-05635.htm)). A token whose release and pricing Xeroth controls does not fit that description. It would fit only if the treasury and fees were set by fixed code or by holders rather than by Xeroth, which conflicts with the decision that Xeroth sets prices.

### E. Pay US researchers in dollars

Cash for work is not a security. The cost is real money where the rest of the world is paid in tokens.

### What the combinations leave

None pays an open crowd of US researchers in a fungible token. Route A leaves them unpaid. Route B pays named contributors in locked tokens under individual contracts, which does not scale to an open crowd. Route C is only a proposal. Route D means Xeroth giving up control of the treasury and pricing. Route E is cash.

## EU: what fungible tokens require

Under MiCA, a crypto-asset offered for work is not offered free, because the offeror receives a non-monetary benefit. The white paper, its notification and publication are then needed unless the offer goes to fewer than 150 people per member state or brings no more than €1,000,000 of consideration in the EU over 12 months ([ESMA, Article 4](https://www.esma.europa.eu/publications-and-data/interactive-single-rulebook/mica/article-4-offers-public-crypto-assets-other)). Even inside those exceptions, the offeror must be a legal person, prepare its marketing communications to MiCA's standard and meet the general conduct duties.

- **Count paid recipients per member state.** Atlas already records each paid contributor's country. Holding paid mode at 149 recipients in any one member state keeps Xeroth inside the first exception. The cap is per country, so the EU as a whole can hold many more.
- **Do not rely on the €1,000,000 exception.** Consideration here is the value of work received, which has no agreed measure, so the person-count exception is the one Atlas can prove.
- **Keep task wording factual.** Fees, conditions and risks stated plainly meet the marketing-communication standard that applies even inside the exceptions.

Once a member state reaches 149, new paid contributors there join free mode until Xeroth prepares and notifies a white paper. Certificates are outside MiCA if they are unique and non-fungible, which is assessed case by case; see the certificate rules below.

### Other structures tested for fungible tokens

| Structure | Why it fails |
| --- | --- |
| Renaming the token, or a separate brand | The rules turn on what the token is and who issues, controls and promotes it, not on its name |
| An offshore company owned by Xeroth paying UK and US researchers | The UK promotion rule follows the UK recipient, and US securities law follows the US recipient. It does fix the October 2027 dealing activity for researchers elsewhere |
| An independent foundation or DAO paying UK researchers | The offence moves from Xeroth to the foundation; it does not become lawful. The FCA has sued an overseas exchange in the High Court for promotions capable of having effect in the UK ([CMS](https://cms.law/en/sgp/legal-updates/global-cryptoexchange-sued-by-uk-regulator-for-breaching-financial-promotions-rules)), and Xeroth arranging the payments risks being treated as a party |
| Calling research "validation" so tokens count as protocol rewards | The reward exclusion covers only tokens created automatically for maintaining a blockchain or validating transactions ([PERG 18](https://handbook.fca.org.uk/handbook/perg18)); research is neither |
| Unannounced grants after the work, so nothing was promised | A regular pattern of rewards for work is consideration in substance, and the no-consideration exclusion fails where some form of consideration is given ([PERG 18](https://handbook.fca.org.uk/handbook/perg18)) |

## Research certificates: what Xeroth issues instead

Every route above that keeps a fungible token fails for UK and US researchers, or needs cash, a second company or FCA authorisation. A research certificate avoids all of it because it is not fungible. Xeroth issues one to every researcher who completes an accepted task, wherever they live.

- **UK.** All three UK parts apply only to a qualifying cryptoasset, which must be both fungible and transferable. A non-fungible token is not a qualifying cryptoasset ([FCA PERG 18](https://handbook.fca.org.uk/handbook/perg18/perg18s4)), and neither is one that can only be redeemed with the issuer for the issuer's own goods or services ([paragraph 26F](https://www.legislation.gov.uk/uksi/2005/1529/schedule/1/paragraph/26F)). The promotion rule applies to overseas firms whose communications can have an effect in the UK, even if they do not target UK consumers ([FCA](https://www.fca.org.uk/publication/correspondence/letter-to-cryptoasset-firms-financial-promotions-regime.pdf)).
- **US.** The test is whether holders expect profit from the issuer's essential managerial efforts. The March 2026 interpretation names four kinds of crypto asset that are not securities: digital commodities, digital collectibles (which include certain NFTs), digital tools and stablecoins ([Winston & Strawn](https://www.winston.com/en/blogs-and-podcasts/capital-markets-and-securities-law-watch/sec-clarifies-the-application-of-federal-securities-laws-to-crypto-assets)).

### What a certificate is

One certificate is issued for each accepted result. It identifies the result, the task and the date, and points to the public proof record for that result (below). The contributor's research name is kept in Atlas's record, not on the chain, because a chain cannot be edited and data protection law gives people the right to have personal data removed. No two certificates are the same, because no two results are the same. A certificate is worth whatever collectors, employers or other researchers will pay for a verified record of that result, which for most results will be little.

Atlas calls it a certificate, not an NFT. The name has no legal effect either way: in the SEC's words, it is the economic reality of the offering, "not the labels you put on it", that decides whether something is a security ([Willkie](https://willkie.com/publications/2023/09/sec-settles-first-of-its-kind-enforcement-action)). Atlas can tell researchers plainly that a certificate is a digital asset its owner can transfer or sell.

### The public proof record

When Atlas accepts a result, Xeroth writes to the blockchain, in its own name, the fingerprints (hashes) of:

- the exact claim text;
- the source paper's identifier;
- the Lean proof file and the Lean version, where there is one;
- the reviewers' verdicts;
- the time of acceptance.

A hash is a short fingerprint computed from a file; changing one character of the file changes the fingerprint. The full content stays in Atlas's store. Anyone can recompute the fingerprints and check them against the chain, so the record cannot be altered after the fact without that showing. This record belongs to Xeroth and is held for no one, so writing it is not a regulated activity.

What the record proves depends on the result:

- **Lean results:** anyone can rerun Lean on the recorded statement and proof and get the same answer without trusting Xeroth.
- **Reviewer-judged results:** the record proves that Atlas accepted the result at that time on that evidence, not that the result is right.
- **Corrections:** an acceptance later found wrong stays on the chain. The correction is a new record that points back to the original.

### Holding certificates until the researcher claims them

If Xeroth minted certificates and held them for researchers, it would be a custodian wallet provider under the Money Laundering Regulations: a business that safeguards cryptoassets, or the keys to them, on behalf of its customers ([regulation 14A](https://legislation.gov.uk/uksi/2017/692/regulation/14A)). That definition has no fungibility test, and the FCA says it may capture non-fungible tokens ([PERG 18.12](https://handbook.fca.org.uk/handbook/perg18/perg18s12)). Custodian wallet providers must register with the FCA.

So a certificate is not minted until its owner claims it. Until then Atlas holds an entitlement in its own database, which is not on a blockchain and is not a cryptoasset. When the researcher asks for the certificate, it is minted straight into the researcher's wallet, and Xeroth pays the network fee. To the researcher this works the same as Xeroth holding it for them; in law, Xeroth never holds a cryptoasset for anyone.

### Rules the certificates keep

| Rule | Reason |
| --- | --- |
| One certificate per result; no numbered editions, no splitting into shares | Splitting or identical editions make them fungible, which brings back all three UK rules. In the EU, issuing NFTs in a large series or collection is an indicator of fungibility ([Austrian FMA](https://www.fma.gv.at/en/cross-sectoral-topics/markets-in-crypto-assets-regulation-micar/non-fungible-tokens-nfts/)) |
| No right to Xeroth tokens, cash, revenue, or conversion into tokens later | A right to a fungible token or to income would make the certificate a qualifying cryptoasset or a security |
| Xeroth never sells certificates; they are issued only for accepted work | Impact Theory and Stoner Cats both sold NFTs for money to fund the company |
| Atlas states that certificates can be sold, and never that their value will rise or depends on Atlas succeeding; Xeroth does not promote trading | In Stoner Cats the marketing highlighted resale, and the SEC found buyers expected profit because a successful series could raise resale prices ([Ballard Spahr](https://www.ballardspahr.com/insights/alerts-and-articles/2023/09/second-sec-nft-enforcement-action-finds-another-nft-to-be-a-security)) |
| Minted only when claimed, straight to the owner's wallet | Holding minted certificates for researchers is custodian wallet business |
| UK adverts for certificates follow the Advertising Standards Authority code | NFTs sit outside the FCA promotion regime and under the ASA |

The EU position is assessed case by case. Atlas certificates are a collection, which counts towards fungibility; each certificate's value comes from its own result, which counts against.

### What Xeroth must have ready

Before the first certificate is issued:

- **The certificate contract.** One unique token per accepted result, with no editions, no shares and no rights attached, minted only on claim and only to the claimant's wallet. The earlier [fungible test contract](https://github.com/OpenXeroth/xeroth-atlas/blob/6ed77ee62333eb14a16aeb6fad86ba281c533bdb/contracts/XerothToken.sol) is retired. The certificate contract has been exercised on Base Sepolia.
- **The proof record.** At acceptance, Atlas writes the fingerprints of the result to the chain in Xeroth's name.
- **The entitlement and claim step.** Atlas records each certificate owed and mints it when the researcher claims it.
- **Sanctions screening at claim.** The claimant and the wallet are screened before minting, as set out in the sanctions section below.
- **Factual wording.** Task pages and certificates state what the certificate records and that it can be transferred or sold, and nothing about its value.

## Sanctions: applies to certificates as well

UK financial sanctions cover economic resources as well as funds, so a certificate given to a designated person is caught in the same way as a token. Liability stays strict whatever Xeroth does, but OFSI weighs intention, knowledge and reasonable cause when it sets a penalty ([Ropes & Gray](https://www.ropesgray.com/en/insights/viewpoints/102mmlv/ofsi-updates-transparency-incentives-and-strategic-focus-in-sanctions-enforcem)), and whether systems and controls were proportionate and reasonable is a listed factor ([A&O Shearman](https://www.aoshearman.com/en/insights/ao-shearman-on-investigations/ofsi-updates-financial-sanctions-enforcement-framework)). The aim is therefore to make a breach unlikely and, if one happens, to show proportionate controls and report it fast.

| Control | What it catches | Status in the design |
| --- | --- | --- |
| Screen every wallet against the sanctioned digital currency addresses on OFAC's list, refreshed daily, at the certificate claim | Listed wallet addresses | In the claim step |
| Refuse claims from Russia, Iran, North Korea, Syria, Cuba and the occupied areas of Ukraine, by declared residence and network location, as Xeroth policy beyond what UK law requires, from a committed file that cites a source for each | People in those territories who answer honestly or connect directly | In the claim step |
| Screen each paid contributor's name, date of birth and country against the UK Sanctions List | A listed person using a fresh wallet | In the claim step. A name match with a different date of birth clears; any other match holds the claim |
| Refuse payouts to wallets that have received funds from listed addresses | Wallets one step from a listed address | Not in the design; needs a screening service that traces funding history |
| Record every screening result with each payout | Evidence of proportionate controls | In the claim step: each result is saved with the claim |
| Report any suspected breach to OFSI at once | Reduces the penalty | Partly: a held claim emails the operator the details an OFSI report needs. The report itself is the operator's |

Name screening is the one control that closes the fresh-wallet gap. It needs a name, date of birth and country from each claimant, but not an identity check, and the list is free: the UK Sanctions List published by the Foreign, Commonwealth and Development Office is now the single source of UK designations ([Herbert Smith Freehills Kramer](https://www.hsfkramer.com/de/notes/fsrandcorpcrime/2026-posts/sanctions-tracker-uk-trade-sanctions-focus)). A person who lies about their name passes, so it lowers the risk rather than removing it.

If a breach happens, a prompt voluntary disclosure with full co-operation earns a discount of up to 30% of the penalty, and a settlement a further 20% ([CMS](https://cms.law/en/gbr/legal-updates/ofsi-unveils-enhanced-uk-sanctions-enforcement-guidance-what-s-new)). OFSI has cut disclosure credit for a four-month delay between detection and report ([Gibson Dunn](https://www.gibsondunn.com/wp-content/uploads/2026/04/Polieri-A-New-Era-For-UK-Financial-Sanctions-Enforcement-Law360-4-16-26.pdf)), so the report must go out as soon as a match is found.

## Sources

All pages read on 2 December 2026. Links in the tables and sections above go to the passage relied on.

- UK: [Financial Promotion Order 2005](https://www.legislation.gov.uk/uksi/2005/1529/contents), [Cryptoassets Regulations 2026, Schedule 1](https://www.legislation.gov.uk/uksi/2026/102/schedule/1), [FCA PERG 18](https://handbook.fca.org.uk/handbook/perg18), [FCA s.21 approvers](https://www.fca.org.uk/firms/new-regime-cryptoasset-regulation/s21-approvers), [OFSI enforcement guidance](https://www.gov.uk/government/publications/financial-sanctions-enforcement-and-monetary-penalties-guidance/financial-sanctions-enforcement-and-monetary-penalties-guidance)
- EU: [MiCA Article 4, ESMA rulebook](https://www.esma.europa.eu/publications-and-data/interactive-single-rulebook/mica/article-4-offers-public-crypto-assets-other)
- US: [SEC and CFTC interpretation, March 2026](https://www.govinfo.gov/content/pkg/FR-2026-03-23/html/2026-05635.htm), [SEC Rule 701](https://www.sec.gov/smallbusiness/exemptofferings/rule701), [Regulation S, Rule 903](https://www.ecfr.gov/current/title-17/chapter-II/part-230/section-230.903), [SEC proposed Regulation Crypto Assets](https://sec.gov/rules-regulations/2026/08/s7-2026-27)
- Certificates: [FCA PERG 18.4 (fungibility)](https://handbook.fca.org.uk/handbook/perg18/perg18s4), [Money Laundering Regulations, regulation 14A](https://legislation.gov.uk/uksi/2017/692/regulation/14A), [FCA PERG 18.12](https://handbook.fca.org.uk/handbook/perg18/perg18s12), [SEC v Impact Theory (TechCrunch)](https://techcrunch.com/?p=2591642), [SEC v Stoner Cats (Ballard Spahr)](https://www.ballardspahr.com/insights/alerts-and-articles/2023/09/second-sec-nft-enforcement-action-finds-another-nft-to-be-a-security), [Austrian FMA on NFTs under MiCA](https://www.fma.gv.at/en/cross-sectoral-topics/markets-in-crypto-assets-regulation-micar/non-fungible-tokens-nfts/)
- Other countries: as linked in the country matrix

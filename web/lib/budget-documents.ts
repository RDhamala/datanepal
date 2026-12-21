/**
 * The exact document behind each fiscal year's budget figures (audit F5).
 *
 * The catalog's url is each publisher's category page, which lists every
 * year's PDF under titles in Nepali; a reader checking one figure had to find
 * the right file themselves. These are the files the connectors read --
 * ingestion/sources/mof_transfers.py BOOKS and fcgo_statements.py STATEMENTS
 * -- and attribution.test.ts fails if the two drift apart.
 */
export const MOF_BOOKS: Readonly<Record<string, string>> = {
  "FY 2079/80":
    "https://giwmscdnone.gov.np/media/pdf_upload/%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%A4%E0%A4%B0%20%E0%A4%B8%E0%A4%B0%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A5%80%20%E0%A4%B5%E0%A4%BF%E0%A4%A4%E0%A5%8D%E0%A4%A4%E0%A5%80%E0%A4%AF%20%E0%A4%B9%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A4%BE%E0%A4%A8%E0%A5%8D%E0%A4%A4%E0%A4%B0%E0%A4%A3%20%E0%A5%A8%E0%A5%A6%E0%A5%AD%E0%A5%AF-%E0%A5%AE%E0%A5%A6_evp65cw.pdf",
  "FY 2080/81":
    "https://giwmscdnone.gov.np/media/pdf_upload/1685431681_Fiscal%20Transfer%202080_wo3vvdq.pdf",
  "FY 2081/82":
    "https://giwmscdnone.gov.np/media/pdf_upload/1717162262_%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%A4%E0%A4%B0%20%E0%A4%B8%E0%A4%B0%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A5%80%20%E0%A4%B5%E0%A4%BF%E0%A4%A4%E0%A5%8D%E0%A4%A4%E0%A5%80%E0%A4%AF%20%E0%A4%B9%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A4%BE%E0%A4%A8%E0%A5%8D%E0%A4%A4%E0%A4%B0%E0%A4%A3%20%E0%A5%A8%E0%A5%A6%E0%A5%AE%E0%A5%A7-%E0%A5%AE%E0%A5%A8_nbaja9d.pdf",
  "FY 2082/83":
    "https://giwmscdnone.gov.np/media/pdf_upload/%E0%A4%B5%E0%A4%BF%E0%A4%A4%E0%A5%8D%E0%A4%A4%E0%A5%80%E0%A4%AF%20%E0%A4%B9%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A4%BE%E0%A4%A8%E0%A5%8D%E0%A4%A4%E0%A4%B0%E0%A4%A3_s19ud4v.pdf",
};

/** FCGO's consolidated financial statement for each year it is read from. */
export const FCGO_STATEMENTS: Readonly<Record<string, string>> = {
  "FY 2079/80": "https://giwmscdnone.gov.np/media/pdf_upload/ab-2079-80_t7qdsfb.pdf",
  "FY 2080/81": "https://giwmscdnone.gov.np/media/pdf_upload/ab-2080-81_bynkkcj.pdf",
  "FY 2081/82":
    "https://giwmscdnone.gov.np/media/pdf_upload/2081.82_tqnktsw_kjmqech.pdf",
};

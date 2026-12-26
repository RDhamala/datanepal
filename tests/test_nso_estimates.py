import unittest

from ingestion.sources.nso_estimates import (
    FARMS,
    LOCAL,
    POVERTY,
    SURVEY,
    read_batch,
    validate_batch,
)


class EstimateTests(unittest.TestCase):
    def test_local_and_district_controls(self):
        batch = read_batch()
        self.assertEqual(len(batch[POVERTY]), 830)
        self.assertEqual(len(batch[LOCAL]), 753)
        self.assertEqual(len(batch[FARMS]), 85)
        self.assertEqual(batch[POVERTY]["NP0331201"]["headcount_pct"], 7.7)
        self.assertEqual(batch[POVERTY]["NP0558302"]["headcount_pct"], 35.48)
        simkot = "NP0666402"
        self.assertEqual(batch[POVERTY][simkot]["headcount_pct"], 14.31)
        self.assertEqual(batch[LOCAL][simkot]["area_ha"], 837)
        self.assertEqual(batch[LOCAL][simkot]["farm_population"], 9886)
        self.assertEqual(batch[FARMS]["NP0444"]["holdings"], 21792)

    def test_reject_dropped_district(self):
        batch = read_batch()
        del batch[POVERTY]["NP0444"]
        with self.assertRaisesRegex(ValueError, "geography"):
            validate_batch(batch)

    def test_reject_misread_decimal(self):
        batch = read_batch()
        batch[POVERTY]["NP0331201"]["headcount_pct"] = 77
        with self.assertRaisesRegex(ValueError, "headcount"):
            validate_batch(batch)

    def test_reject_swapped_codes(self):
        batch = read_batch()
        batch[LOCAL]["NP0666402"]["serial"] = 602
        with self.assertRaisesRegex(ValueError, "geography"):
            validate_batch(batch)

    def test_reject_malformed_uncertainty(self):
        batch = read_batch()
        batch[LOCAL]["NP0666402"]["area_low"] = 838
        with self.assertRaisesRegex(ValueError, "interval"):
            validate_batch(batch)

    def test_reject_bad_control_total(self):
        batch = read_batch()
        batch[FARMS]["NP0444"]["dry_ha"] += 20
        batch[FARMS]["NP0444"]["area_ha"] += 20
        with self.assertRaisesRegex(ValueError, "municipal hectares"):
            validate_batch(batch)

    def test_survey_covers_nepal_and_every_province(self):
        survey = read_batch()[SURVEY]
        self.assertEqual(len(survey), 8)
        self.assertEqual(survey["NP"]["headcount_pct"], 20.27)
        self.assertEqual(survey["NP07"]["headcount_pct"], 34.16)

    def test_reject_misread_survey_interval(self):
        batch = read_batch()
        batch[SURVEY]["NP04"]["high_95"] = 51.11
        with self.assertRaisesRegex(ValueError, "survey interval"):
            validate_batch(batch)

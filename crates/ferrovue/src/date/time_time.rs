use time::UtcDateTime;

use super::{DateOutOfRange, JsDate, JsTime};

impl From<UtcDateTime> for JsDate {
    /// The date floored to the millisecond, as `new Date()` takes the time it is given.
    fn from(t: UtcDateTime) -> JsDate {
        JsDate::from_millis(t.unix_timestamp_nanos().div_euclid(1_000_000) as f64)
    }
}

impl TryFrom<JsDate> for UtcDateTime {
    type Error = DateOutOfRange;

    fn try_from(date: JsDate) -> Result<UtcDateTime, DateOutOfRange> {
        if !date.is_valid() {
            return Err(DateOutOfRange(date));
        }
        UtcDateTime::from_unix_timestamp_nanos(i128::from(date.time_value() as i64) * 1_000_000)
            .map_err(|_| DateOutOfRange(date))
    }
}

impl JsTime for UtcDateTime {
    fn time_value(&self) -> f64 {
        JsDate::from(*self).time_value()
    }

    fn from_time_value(t: f64) -> Option<UtcDateTime> {
        UtcDateTime::try_from(JsDate::from_millis(t)).ok()
    }
}

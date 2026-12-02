use jiff::Timestamp;

use super::{DateOutOfRange, JsDate, JsTime};

impl From<Timestamp> for JsDate {
    /// The timestamp floored to the millisecond, as `new Date()` takes the time it is given.
    fn from(t: Timestamp) -> JsDate {
        JsDate::from_millis(t.as_nanosecond().div_euclid(1_000_000) as f64)
    }
}

impl TryFrom<JsDate> for Timestamp {
    type Error = DateOutOfRange;

    fn try_from(date: JsDate) -> Result<Timestamp, DateOutOfRange> {
        if !date.is_valid() {
            return Err(DateOutOfRange(date));
        }
        Timestamp::from_millisecond(date.time_value() as i64).map_err(|_| DateOutOfRange(date))
    }
}

impl JsTime for Timestamp {
    fn time_value(&self) -> f64 {
        JsDate::from(*self).time_value()
    }

    fn from_time_value(t: f64) -> Option<Timestamp> {
        Timestamp::try_from(JsDate::from_millis(t)).ok()
    }
}

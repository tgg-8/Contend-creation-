"""US states with the time zone tag used for each one.

States that span two zones get the zone where most of the population lives.
"""

# name: (abbreviation, timezone tag)
STATES = {
    "Alabama": ("AL", "central"),
    "Alaska": ("AK", "alaska"),
    "Arizona": ("AZ", "mountain"),
    "Arkansas": ("AR", "central"),
    "California": ("CA", "pacific"),
    "Colorado": ("CO", "mountain"),
    "Connecticut": ("CT", "eastern"),
    "Delaware": ("DE", "eastern"),
    "District of Columbia": ("DC", "eastern"),
    "Florida": ("FL", "eastern"),
    "Georgia": ("GA", "eastern"),
    "Hawaii": ("HI", "hawaii"),
    "Idaho": ("ID", "mountain"),
    "Illinois": ("IL", "central"),
    "Indiana": ("IN", "eastern"),
    "Iowa": ("IA", "central"),
    "Kansas": ("KS", "central"),
    "Kentucky": ("KY", "eastern"),
    "Louisiana": ("LA", "central"),
    "Maine": ("ME", "eastern"),
    "Maryland": ("MD", "eastern"),
    "Massachusetts": ("MA", "eastern"),
    "Michigan": ("MI", "eastern"),
    "Minnesota": ("MN", "central"),
    "Mississippi": ("MS", "central"),
    "Missouri": ("MO", "central"),
    "Montana": ("MT", "mountain"),
    "Nebraska": ("NE", "central"),
    "Nevada": ("NV", "pacific"),
    "New Hampshire": ("NH", "eastern"),
    "New Jersey": ("NJ", "eastern"),
    "New Mexico": ("NM", "mountain"),
    "New York": ("NY", "eastern"),
    "North Carolina": ("NC", "eastern"),
    "North Dakota": ("ND", "central"),
    "Ohio": ("OH", "eastern"),
    "Oklahoma": ("OK", "central"),
    "Oregon": ("OR", "pacific"),
    "Pennsylvania": ("PA", "eastern"),
    "Rhode Island": ("RI", "eastern"),
    "South Carolina": ("SC", "eastern"),
    "South Dakota": ("SD", "central"),
    "Tennessee": ("TN", "central"),
    "Texas": ("TX", "central"),
    "Utah": ("UT", "mountain"),
    "Vermont": ("VT", "eastern"),
    "Virginia": ("VA", "eastern"),
    "Washington": ("WA", "pacific"),
    "West Virginia": ("WV", "eastern"),
    "Wisconsin": ("WI", "central"),
    "Wyoming": ("WY", "mountain"),
}

_BY_ABBR = {abbr: name for name, (abbr, _tz) in STATES.items()}


def normalize_state(value: str) -> str | None:
    """Return the full state name for a name or abbreviation, or None."""
    if not value:
        return None
    v = value.strip()
    if v.upper() in _BY_ABBR:
        return _BY_ABBR[v.upper()]
    for name in STATES:
        if name.lower() == v.lower():
            return name
    return None


def abbreviation(state: str) -> str:
    return STATES[normalize_state(state)][0]


def timezone_tag(state: str) -> str:
    return STATES[normalize_state(state)][1]

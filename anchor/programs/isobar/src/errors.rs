use anchor_lang::prelude::*;

#[error_code]
pub enum IsobarError {
    #[msg("Question is too long")]
    QuestionTooLong,
    #[msg("Close time must be in the future")]
    CloseTimeInPast,
    #[msg("min_reports must be between 1 and 8")]
    InvalidMinReports,
    #[msg("Invalid market kind")]
    InvalidKind,
    #[msg("Bet amount must be greater than zero")]
    InvalidBetAmount,
    #[msg("Betting is closed for this market")]
    BettingClosed,
    #[msg("Market is not open")]
    MarketNotOpen,
    #[msg("Stake is below the minimum")]
    StakeTooLow,
    #[msg("Reports are not accepted right now")]
    ReportWindowClosed,
    #[msg("Reporter kind does not match the market")]
    ReporterKindMismatch,
    #[msg("Reporter does not cover this market's cell")]
    ReporterCellMismatch,
    #[msg("Reporter already reported on this market")]
    DuplicateReport,
    #[msg("Market already has the maximum number of reports")]
    TooManyReports,
    #[msg("Binary reports must be 0 or 1")]
    InvalidBinaryValue,
    #[msg("Not enough reports yet and the report window is still open")]
    ResolutionTooEarly,
    #[msg("Reporter accounts must be passed in report order")]
    ReporterAccountsMismatch,
    #[msg("Market is not settled")]
    NotSettled,
    #[msg("Already claimed")]
    AlreadyClaimed,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("Invalid config value")]
    InvalidConfig,
    #[msg("k must be 1, 3 or 5")]
    InvalidK,
    #[msg("Bounty must be greater than zero")]
    InvalidBounty,
    #[msg("Request is not open")]
    RequestNotOpen,
    #[msg("Request deadline has passed")]
    RequestExpired,
    #[msg("Request already has enough answers")]
    RequestFull,
    #[msg("Not enough answers yet and the deadline has not passed")]
    RequestTooEarly,
    #[msg("Requester account does not match")]
    RequesterMismatch,
    #[msg("Only the admin can do this")]
    Unauthorized,
    #[msg("Repayment share must be between 10% and 100%")]
    InvalidShare,
    #[msg("Amount must be greater than zero")]
    InvalidAmount,
    #[msg("Expected an Ed25519 signature check right before this instruction")]
    MissingDeviceSignature,
    #[msg("The signature is not from this station's device key or not over this report")]
    BadDeviceSignature,
    #[msg("Tolerance cannot be negative")]
    InvalidTolerance,
}

package com.vrevium.hris.auth.exception;

import com.vrevium.hris.exception.BusinessException;
import org.springframework.http.HttpStatus;

public class AccountLockedException extends BusinessException {

    public AccountLockedException() {
        super(HttpStatus.LOCKED, "ACCOUNT_LOCKED",
                "Account locked due to too many failed login attempts. Try again later.");
    }
}

package com.vrevium.hris.auth.exception;

import com.vrevium.hris.exception.BusinessException;
import org.springframework.http.HttpStatus;

public class InvalidTokenException extends BusinessException {

    public InvalidTokenException() {
        super(HttpStatus.BAD_REQUEST, "INVALID_TOKEN", "Invalid or expired token");
    }
}

package com.library.controller;

import com.library.dto.LoanDto;
import com.library.entity.Loan.LoanStatus;
import com.library.service.LoanService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/loans")
public class LoanController {

    private final LoanService loanService;

    public LoanController(LoanService loanService) {
        this.loanService = loanService;
    }

    @GetMapping
    public List<LoanDto> getAll(@RequestParam(required = false) LoanStatus status,
                                @RequestParam(required = false) Long memberId) {
        return loanService.getAll(status, memberId);
    }

    @GetMapping("/{id}")
    public LoanDto getById(@PathVariable Long id) {
        return loanService.getById(id);
    }

    @PostMapping
    public ResponseEntity<LoanDto> create(@Valid @RequestBody LoanDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(loanService.create(dto));
    }

    @PutMapping("/{id}")
    public LoanDto update(@PathVariable Long id, @Valid @RequestBody LoanDto dto) {
        return loanService.update(id, dto);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        loanService.delete(id);
        return ResponseEntity.noContent().build();
    }
}
